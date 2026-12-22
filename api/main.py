import os
import sqlite3
from contextlib import closing
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="API de inventario")
DB = os.getenv("DB_PATH", "inventario.db")


class Producto(BaseModel):
    nombre: str = Field(min_length=1)
    cantidad: int = Field(ge=0)
    precio: float = Field(gt=0)


def consultar(sql, params=()):
    with closing(sqlite3.connect(DB)) as con, con:
        con.row_factory = sqlite3.Row
        cur = con.execute(sql, params)
        return [dict(f) for f in cur.fetchall()], cur.lastrowid, cur.rowcount


consultar("CREATE TABLE IF NOT EXISTS productos"
          "(id INTEGER PRIMARY KEY, nombre TEXT, cantidad INTEGER, precio REAL)")


@app.get("/productos")
def listar():
    return consultar("SELECT * FROM productos")[0]


@app.post("/productos", status_code=201)
def crear(p: Producto):
    _, nuevo_id, _ = consultar(
        "INSERT INTO productos(nombre,cantidad,precio) VALUES(?,?,?)",
        (p.nombre, p.cantidad, p.precio))
    return {"id": nuevo_id, **p.model_dump()}


@app.put("/productos/{id}")
def actualizar(id: int, p: Producto):
    _, _, filas = consultar(
        "UPDATE productos SET nombre=?,cantidad=?,precio=? WHERE id=?",
        (p.nombre, p.cantidad, p.precio, id))
    if not filas:
        raise HTTPException(404, "Producto no encontrado")
    return {"id": id, **p.model_dump()}


@app.delete("/productos/{id}", status_code=204)
def borrar(id: int):
    if not consultar("DELETE FROM productos WHERE id=?", (id,))[2]:
        raise HTTPException(404, "Producto no encontrado")
