import hashlib, hmac, os, secrets, sqlite3, time
from contextlib import closing
from pathlib import Path
from typing import Literal
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

BASE = Path(__file__).parent
app = FastAPI(title="TaskFlow")


def db(sql, params=()):
    with closing(sqlite3.connect(BASE / "taskflow.db")) as con, con:
        con.row_factory = sqlite3.Row
        cur = con.execute(sql, params)
        return [dict(f) for f in cur.fetchall()], cur.lastrowid, cur.rowcount


db("CREATE TABLE IF NOT EXISTS usuarios(id INTEGER PRIMARY KEY, correo TEXT UNIQUE, sal BLOB, clave BLOB)")
db("CREATE TABLE IF NOT EXISTS sesiones(token TEXT PRIMARY KEY, usuario INTEGER, expira REAL)")
db("CREATE TABLE IF NOT EXISTS tareas(id INTEGER PRIMARY KEY, usuario INTEGER, titulo TEXT, "
   "estado TEXT, prioridad TEXT, categoria TEXT, fecha TEXT)")


class Cuenta(BaseModel):
    correo: str = Field(pattern=r"^\S+@\S+\.\S+$")
    clave: str = Field(min_length=8, max_length=100)


class Tarea(BaseModel):
    titulo: str = Field(min_length=1, max_length=150)
    estado: Literal["Pendiente", "En curso", "Hecho"] = "Pendiente"
    prioridad: Literal["Alta", "Media", "Baja"] = "Media"
    categoria: str = Field("General", max_length=30)
    fecha: str = ""


def cifrar(clave, sal):
    return hashlib.pbkdf2_hmac("sha256", clave.encode(), sal, 600_000)


def sesion(usuario):
    token = secrets.token_urlsafe(32)
    db("INSERT INTO sesiones VALUES(?,?,?)", (token, usuario, time.time() + 86400))
    return {"token": token}


def actual(authorization: str = Header("")):
    filas = db("SELECT usuario FROM sesiones WHERE token=? AND expira>?",
               (authorization.removeprefix("Bearer "), time.time()))[0]
    if not filas:
        raise HTTPException(401, "Inicia sesión")
    return filas[0]["usuario"]


@app.post("/api/registro", status_code=201)
def registro(c: Cuenta):
    sal = os.urandom(16)
    try:
        uid = db("INSERT INTO usuarios(correo,sal,clave) VALUES(?,?,?)",
                 (c.correo.lower(), sal, cifrar(c.clave, sal)))[1]
    except sqlite3.IntegrityError:
        raise HTTPException(409, "Ese correo ya está registrado")
    return sesion(uid)


@app.post("/api/login")
def login(c: Cuenta):
    filas = db("SELECT * FROM usuarios WHERE correo=?", (c.correo.lower(),))[0]
    if not filas or not hmac.compare_digest(filas[0]["clave"], cifrar(c.clave, filas[0]["sal"])):
        raise HTTPException(401, "Correo o contraseña incorrectos")
    return sesion(filas[0]["id"])


@app.get("/api/tareas")
def listar(uid: int = Depends(actual)):
    return db("SELECT * FROM tareas WHERE usuario=? ORDER BY id DESC", (uid,))[0]


@app.post("/api/tareas", status_code=201)
def crear(t: Tarea, uid: int = Depends(actual)):
    nuevo = db("INSERT INTO tareas(usuario,titulo,estado,prioridad,categoria,fecha) VALUES(?,?,?,?,?,?)",
               (uid, t.titulo, t.estado, t.prioridad, t.categoria, t.fecha))[1]
    return {"id": nuevo}


@app.put("/api/tareas/{id}")
def editar(id: int, t: Tarea, uid: int = Depends(actual)):
    n = db("UPDATE tareas SET titulo=?,estado=?,prioridad=?,categoria=?,fecha=? WHERE id=? AND usuario=?",
           (t.titulo, t.estado, t.prioridad, t.categoria, t.fecha, id, uid))[2]
    if not n:
        raise HTTPException(404, "Tarea no encontrada")
    return {"id": id}


@app.delete("/api/tareas/{id}", status_code=204)
def borrar(id: int, uid: int = Depends(actual)):
    if not db("DELETE FROM tareas WHERE id=? AND usuario=?", (id, uid))[2]:
        raise HTTPException(404, "Tarea no encontrada")


@app.get("/")
def inicio():
    return FileResponse(BASE / "index.html")


@app.get("/app.js")
def script():
    return FileResponse(BASE / "app.js")


@app.get("/tareas.css")
def estilo():
    return FileResponse(BASE / "tareas.css")