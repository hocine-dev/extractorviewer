# ExtractorViewer

Interface web Flask pour extraire le contenu de PDF et d’images (JPG, JPEG, PNG) jusqu’à 50 Mo. Déposez un fichier, lancez l’extraction, puis consultez le résultat en HTML ou en Markdown brut.

## Démarrage local

Depuis la racine du dépôt, avec Python 3.11 :

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python app.py
```

Ouvrez [ExtractorViewer](http://127.0.0.1:5000).

## Service d’extraction

L’application envoie les fichiers à un service GPU séparé, qui doit être démarré à l’adresse `http://127.0.0.1:8000` et exposer `POST /extract`. Si le service utilise une autre adresse, modifiez `GPU_SERVICE_URL` dans [`app.py`](app.py).

Les résultats sont enregistrés localement dans `results/`, un dossier ignoré par Git.
