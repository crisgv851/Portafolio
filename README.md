# Portafolio

- `index.html`: página principal
- `gastos/`: control de gastos
- `tareas/`: tablero de tareas
- `api/`: API de inventario

## Ver la web
Abre `index.html` en el navegador.

## Ejecutar la API
    cd api
    python -m venv .venv
    source .venv/bin/activate   # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    uvicorn main:app --reload   # documentación en http://127.0.0.1:8000/docs
    pytest

## Publicar
Sube la carpeta a GitHub y activa Settings > Pages (rama main).
