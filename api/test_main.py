import os
import tempfile

os.environ["DB_PATH"] = os.path.join(tempfile.mkdtemp(), "test.db")

from fastapi.testclient import TestClient
from main import app

cliente = TestClient(app)


def test_crear_y_listar():
    r = cliente.post("/productos", json={"nombre": "Teclado", "cantidad": 3, "precio": 80000})
    assert r.status_code == 201
    assert any(p["nombre"] == "Teclado" for p in cliente.get("/productos").json())


def test_rechaza_cantidad_negativa():
    r = cliente.post("/productos", json={"nombre": "Mouse", "cantidad": -1, "precio": 100})
    assert r.status_code == 422


def test_borrar_inexistente():
    assert cliente.delete("/productos/999").status_code == 404


def test_buscar_y_resumen():
    cliente.post("/productos", json={"nombre": "Monitor", "cantidad": 2, "precio": 500000})
    encontrados = cliente.get("/productos?buscar=moni").json()
    assert encontrados[0]["nombre"] == "Monitor"
    assert cliente.get("/productos/resumen").json()["valor_total"] >= 1000000