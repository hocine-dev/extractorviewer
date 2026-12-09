const form = document.getElementById("extract-form");
const fileInput = document.getElementById("file");
const dropzone = document.getElementById("dropzone");
const uploadPrompt = document.getElementById("upload-prompt");
const selectedFileCard = document.getElementById("selected-file");
const selectedName = document.getElementById("selected-name");
const selectedMeta = document.getElementById("selected-meta");
const removeButton = document.getElementById("remove-file");
const submitButton = document.getElementById("submit-button");
const submitLabel = document.getElementById("submit-label");
const emptyState = document.getElementById("empty-state");
const loading = document.getElementById("loading");
const results = document.getElementById("results");
const errorBox = document.getElementById("error");
const errorMessage = document.getElementById("error-message");
const announcement = document.getElementById("announcement");
const timer = document.getElementById("timer");
const resultFilename = document.getElementById("filename");
const resultDuration = document.getElementById("duration");
const htmlLink = document.getElementById("html-link");
const markdownLink = document.getElementById("markdown-link");

const acceptedExtensions = new Set(["pdf", "jpg", "jpeg", "png"]);
const maxFileSize = 50 * 1024 * 1024;
const numberFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

let selectedFile = null;
let isProcessing = false;

function showError(message) {
    errorBox.hidden = !message;
    errorMessage.textContent = message;
}

function formatFileSize(bytes) {
    if (bytes >= 1024 * 1024) return `${numberFormat.format(bytes / (1024 * 1024))} Mo`;
    if (bytes >= 1024) return `${numberFormat.format(bytes / 1024)} ko`;
    return `${numberFormat.format(bytes)} o`;
}

function updateSelection(file, extension) {
    selectedFile = file;
    selectedFileCard.hidden = !file;
    uploadPrompt.hidden = Boolean(file);
    submitButton.disabled = !file;
    selectedName.textContent = file?.name ?? "";
    selectedName.title = selectedName.textContent;
    selectedMeta.textContent = file ? `${extension.toUpperCase()} · ${formatFileSize(file.size)}` : "";
    announcement.textContent = file ? `Fichier sélectionné. ${file.name}` : "Aucun fichier sélectionné.";
}

function selectFiles(files) {
    if (isProcessing || files.length === 0) return;

    let message = "";
    const file = files[0];
    const dot = file.name.lastIndexOf(".");
    const extension = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : "";

    if (files.length > 1) {
        message = "Sélectionnez un seul fichier à la fois.";
    } else if (!acceptedExtensions.has(extension)) {
        message = "Choisissez un fichier PDF, JPG, JPEG ou PNG.";
    } else if (file.size > maxFileSize) {
        message = "Le fichier dépasse la limite de 50 Mo.";
    }

    updateSelection(message ? null : file, extension);
    showError(message);
}

fileInput.disabled = false;
fileInput.addEventListener("change", () => {
    selectFiles(fileInput.files);
    fileInput.value = "";
});

removeButton.addEventListener("click", () => {
    updateSelection(null);
    showError("");
    fileInput.focus();
});

dropzone.addEventListener("dragover", (event) => {
    if (!event.dataTransfer.types.includes("Files")) return;

    event.preventDefault();
    event.dataTransfer.dropEffect = isProcessing ? "none" : "copy";
    dropzone.classList.toggle("is-dragging", !isProcessing);
});

dropzone.addEventListener("dragleave", (event) => {
    if (!dropzone.contains(event.relatedTarget)) dropzone.classList.remove("is-dragging");
});

dropzone.addEventListener("drop", (event) => {
    if (!event.dataTransfer.types.includes("Files")) return;

    event.preventDefault();
    dropzone.classList.remove("is-dragging");
    selectFiles(event.dataTransfer.files);
});

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!selectedFile || isProcessing) return;

    showError("");
    emptyState.hidden = true;
    results.hidden = true;
    loading.hidden = false;
    htmlLink.removeAttribute("href");
    markdownLink.removeAttribute("href");
    announcement.textContent = "Extraction en cours.";

    isProcessing = true;
    submitButton.disabled = true;
    fileInput.disabled = true;
    removeButton.disabled = true;
    dropzone.classList.add("is-busy");
    dropzone.classList.remove("is-dragging");
    submitLabel.textContent = "Extraction en cours…";

    const start = performance.now();
    timer.textContent = "0 s";
    const interval = setInterval(() => {
        const seconds = Math.floor((performance.now() - start) / 1000);
        timer.textContent = `${numberFormat.format(seconds)} s`;
    }, 1000);

    try {
        const formData = new FormData();
        formData.append("file", selectedFile);

        const response = await fetch(form.action, { method: "POST", body: formData }).catch(() => {
            throw new Error("Impossible de joindre le service d’extraction. Réessayez dans un instant.");
        });
        const data = await response.json().catch(() => null);

        if (!response.ok || data?.status !== "success") {
            const fallback = response.status === 413
                ? "Le fichier dépasse la limite de 50 Mo."
                : "L’extraction a échoué. Réessayez dans un instant.";
            throw new Error(data?.error || fallback);
        }

        resultFilename.textContent = data.filename;
        resultFilename.title = data.filename;
        resultDuration.textContent = `${numberFormat.format(data.duration)} s`;
        htmlLink.href = data.html_url;
        markdownLink.href = data.markdown_url;
        announcement.textContent = "Extraction terminée. Les résultats HTML et Markdown sont disponibles.";
        results.hidden = false;
    } catch (error) {
        announcement.textContent = "";
        emptyState.hidden = false;
        showError(error.message);
    } finally {
        clearInterval(interval);
        loading.hidden = true;
        isProcessing = false;
        submitButton.disabled = false;
        fileInput.disabled = false;
        removeButton.disabled = false;
        dropzone.classList.remove("is-busy");
        submitLabel.textContent = "Lancer l’extraction";
    }
});
