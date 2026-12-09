import io
import re
import shutil
import time
import uuid
import zipfile
from pathlib import Path

import bleach
import markdown
import requests
from flask import (
    Flask,
    abort,
    jsonify,
    render_template,
    request,
    send_from_directory,
)

app = Flask(__name__)

GPU_SERVICE_URL = "http://127.0.0.1:8000"

RESULTS_DIR = Path(__file__).resolve().parent / "results"
RESULTS_DIR.mkdir(exist_ok=True)

app.config["MAX_CONTENT_LENGTH"] = 51 * 1024 * 1024


@app.get("/health")
def health():
    return jsonify({"status": "ok", "service": "extractorviewer"})


@app.post("/extract")
def extract():
    file = request.files.get("file")

    if not file or not file.filename:
        return jsonify({"error": "Aucun fichier fourni"}), 400

    extension = Path(file.filename).suffix.lower()

    if extension not in {".pdf", ".jpg", ".jpeg", ".png"}:
        return jsonify({"error": "Format non supporté"}), 400

    extraction_id = uuid.uuid4().hex
    output_dir = RESULTS_DIR / extraction_id

    start = time.perf_counter()

    try:
        # Envoyer le document au microservice GPU
        response = requests.post(
            f"{GPU_SERVICE_URL}/extract",
            files={
                "file": (
                    file.filename,
                    file.stream,
                    file.mimetype
                )
            },
            timeout=(5, 930)
        )

        if not response.ok:
            try:
                error_data = response.json()
                error_message = error_data.get(
                    "detail",
                    error_data.get("error", response.text)
                )
            except (ValueError, AttributeError):
                error_message = response.text

            return jsonify({
                "error": str(error_message),
                "status_code": response.status_code
            }), response.status_code

        output_dir.mkdir()

        # Récupérer le Markdown et les images du ZIP
        with zipfile.ZipFile(io.BytesIO(response.content)) as archive:

            if "document.md" not in archive.namelist():
                raise ValueError("Markdown absent du résultat")

            for entry in archive.infolist():

                if entry.is_dir():
                    continue

                name = entry.filename

                # Autoriser uniquement les fichiers attendus
                allowed = (
                    name == "document.md"
                    or re.fullmatch(
                        r"regions/[\w-]+/imgs/[\w.-]+\.(jpg|jpeg|png|webp)",
                        name,
                        re.IGNORECASE
                    )
                )

                if not allowed:
                    raise ValueError("Fichier ZIP non autorisé")

                destination = output_dir / name
                destination.parent.mkdir(parents=True, exist_ok=True)

                with archive.open(entry) as src:
                    with destination.open("wb") as dst:
                        shutil.copyfileobj(src, dst)

        duration = round(time.perf_counter() - start, 2)

        return jsonify({
            "status": "success",
            "id": extraction_id,
            "filename": file.filename,
            "duration": duration,
            "markdown_url": f"/results/{extraction_id}/markdown",
            "html_url": f"/results/{extraction_id}/html"
        })

    except Exception as exc:
        shutil.rmtree(output_dir, ignore_errors=True)
        app.logger.exception("Erreur pendant l'extraction")

        return jsonify({
            "error": str(exc)
        }), 502


@app.get("/results/<extraction_id>/markdown")
def raw_markdown(extraction_id):

    if not re.fullmatch(r"[a-f0-9]{32}", extraction_id):
        return "Résultat invalide", 404

    response = send_from_directory(
        RESULTS_DIR / extraction_id,
        "document.md",
        mimetype="text/plain; charset=utf-8"
    )

    response.headers["X-Content-Type-Options"] = "nosniff"

    return response


@app.get("/results/<extraction_id>/html")
def html_document(extraction_id):
    if not re.fullmatch(r"[a-f0-9]{32}", extraction_id):
        abort(404)

    path = RESULTS_DIR / extraction_id / "document.md"

    if not path.is_file():
        abort(404)

    raw_markdown = path.read_text(encoding="utf-8")
    html_content = markdown.markdown(
        raw_markdown,
        extensions=["tables", "fenced_code", "nl2br"]
    )

    def allowed_attribute(tag, name, value):
        if tag == "img" and name == "src":
            return bool(re.fullmatch(
                r"regions/[\w-]+/imgs/[\w.-]+\.(jpg|jpeg|png|webp)",
                value,
                re.IGNORECASE
            ))

        if tag == "img" and name in {"alt", "width", "height"}:
            return True

        if tag in {"td", "th"} and name in {"colspan", "rowspan"}:
            return value.isdigit()

        return False

    safe_html = bleach.clean(
        html_content,
        tags=[
            "h1", "h2", "h3", "h4", "h5", "h6",
            "p", "div", "span", "br", "hr",
            "strong", "b", "em", "i", "u",
            "ul", "ol", "li",
            "table", "thead", "tbody", "tfoot",
            "tr", "td", "th",
            "img", "pre", "code", "blockquote"
        ],
        attributes=allowed_attribute,
        strip=True
    )

    return render_template(
        "document.html",
        content=safe_html,
        extraction_id=extraction_id
    )


@app.get("/results/<extraction_id>/regions/<region>/imgs/<filename>")
def result_image(extraction_id, region, filename):
    if not re.fullmatch(r"[a-f0-9]{32}", extraction_id):
        abort(404)

    if not re.fullmatch(r"[\w-]+", region):
        abort(404)

    if not re.fullmatch(
        r"[\w.-]+\.(jpg|jpeg|png|webp)",
        filename,
        re.IGNORECASE
    ):
        abort(404)

    directory = RESULTS_DIR / extraction_id / "regions" / region / "imgs"

    response = send_from_directory(directory, filename)
    response.headers["X-Content-Type-Options"] = "nosniff"

    return response


@app.get("/")
def index():
    return render_template("index.html")


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000)
