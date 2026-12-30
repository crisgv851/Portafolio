import calendar, hashlib, hmac, json, os, secrets, sqlite3, time
from contextlib import closing
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Literal
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, field_validator

BASE = Path(__file__).parent
app = FastAPI(title="TaskFlow", version="2.0")


def db(sql, params=()):
    with closing(sqlite3.connect(BASE / "taskflow.db")) as con, con:
        con.row_factory = sqlite3.Row
        cur = con.execute(sql, params)
        return [dict(f) for f in cur.fetchall()], cur.lastrowid, cur.rowcount


db("CREATE TABLE IF NOT EXISTS usuarios(id INTEGER PRIMARY KEY, correo TEXT UNIQUE, sal BLOB, clave BLOB)")
db("CREATE TABLE IF NOT EXISTS sesiones(token TEXT PRIMARY KEY, usuario INTEGER, expira REAL)")
db("CREATE TABLE IF NOT EXISTS tareas(id INTEGER PRIMARY KEY, usuario INTEGER, titulo TEXT, "
   "estado TEXT, prioridad TEXT, categoria TEXT, fecha TEXT)")

columnas = [c["name"] for c in db("PRAGMA table_info(tareas)")[0]]
for nombre, tipo in [("repetir", "TEXT DEFAULT 'No'"), ("recordar", "TEXT DEFAULT ''"),
                     ("subtareas", "TEXT DEFAULT '[]'")]:
    if nombre not in columnas:
        db(f"ALTER TABLE tareas ADD COLUMN {nombre} {tipo}")


class Cuenta(BaseModel):
    correo: str = Field(pattern=r"^\S+@\S+\.\S+$")
    clave: str = Field(min_length=8, max_length=100)


class Sub(BaseModel):
    nombre: str
    lista: bool = False


class Tarea(BaseModel):
    titulo: str = Field(min_length=1, max_length=150)
    estado: Literal["Pendiente", "En curso", "Hecho"] = "Pendiente"
    prioridad: Literal["Alta", "Media", "Baja"] = "Media"
    categoria: str = Field("General", max_length=30)
    fecha: str = ""
    repetir: Literal["No", "Diaria", "Semanal", "Mensual"] = "No"
    recordar: str = ""
    subtareas: list[Sub] = []

    @field_validator("fecha")
    @classmethod
    def validar_fecha(cls, v):
        if v:
            date.fromisoformat(v)
        return v

    @field_validator("recordar")
    @classmethod
    def validar_recordatorio(cls, v):
        if v:
            datetime.fromisoformat(v)
        return v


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


def valores(t):
    return (t.titulo, t.estado, t.prioridad, t.categoria, t.fecha, t.repetir, t.recordar,
            json.dumps([s.model_dump() for s in t.subtareas]))


def insertar(t, uid):
    return db("INSERT INTO tareas(titulo,estado,prioridad,categoria,fecha,repetir,recordar,subtareas,usuario) "
              "VALUES(?,?,?,?,?,?,?,?,?)", (*valores(t), uid))[1]


def siguiente(fecha, repetir):
    if repetir == "Diaria":
        return fecha + timedelta(days=1)
    if repetir == "Semanal":
        return fecha + timedelta(weeks=1)
    anio, mes = (fecha.year + 1, 1) if fecha.month == 12 else (fecha.year, fecha.month + 1)
    return date(anio, mes, min(fecha.day, calendar.monthrange(anio, mes)[1]))


@app.get("/api/tareas")
def listar(uid: int = Depends(actual)):
    filas = db("SELECT * FROM tareas WHERE usuario=? ORDER BY id DESC", (uid,))[0]
    for f in filas:
        f["subtareas"] = json.loads(f["subtareas"])
    return filas


@app.post("/api/tareas", status_code=201)
def crear(t: Tarea, uid: int = Depends(actual)):
    return {"id": insertar(t, uid)}


@app.put("/api/tareas/{id}")
def editar(id: int, t: Tarea, uid: int = Depends(actual)):
    previa = db("SELECT estado FROM tareas WHERE id=? AND usuario=?", (id, uid))[0]
    if not previa:
        raise HTTPException(404, "Tarea no encontrada")
    if t.estado == "Hecho" and previa[0]["estado"] != "Hecho" and t.repetir != "No" and t.fecha:
        vieja = date.fromisoformat(t.fecha)
        nueva = siguiente(vieja, t.repetir)
        aviso = ""
        if t.recordar:
            aviso = (datetime.fromisoformat(t.recordar) + (nueva - vieja)).isoformat(timespec="minutes")
        insertar(t.model_copy(update={
            "estado": "Pendiente", "fecha": nueva.isoformat(), "recordar": aviso,
            "subtareas": [Sub(nombre=s.nombre) for s in t.subtareas]}), uid)
        t.repetir = "No"
    db("UPDATE tareas SET titulo=?,estado=?,prioridad=?,categoria=?,fecha=?,repetir=?,recordar=?,subtareas=? "
       "WHERE id=? AND usuario=?", (*valores(t), id, uid))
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



# Etapa 3: historial, temporizador y Excel
from io import BytesIO
from fastapi import Response
from openpyxl import Workbook

db("CREATE TABLE IF NOT EXISTS historial(id INTEGER PRIMARY KEY, usuario INTEGER, tarea_id INTEGER, "
   "tarea TEXT, accion TEXT, momento TEXT DEFAULT (datetime('now','localtime')))")

for nombre, evento, fila, accion in [
    ("h_crear", "INSERT", "new", "'Creada'"),
    ("h_editar", "UPDATE", "new",
     "CASE WHEN old.estado <> new.estado THEN 'Estado: ' || new.estado ELSE 'Editada' END"),
    ("h_borrar", "DELETE", "old", "'Eliminada'"),
]:
    db(f"CREATE TRIGGER IF NOT EXISTS {nombre} AFTER {evento} ON tareas BEGIN "
       f"INSERT INTO historial(usuario,tarea_id,tarea,accion) "
       f"VALUES({fila}.usuario,{fila}.id,{fila}.titulo,{accion}); END")


class Tiempo(BaseModel):
    tarea_id: int
    minutos: int = Field(ge=1, le=180)


@app.post("/api/tiempo", status_code=201)
def tiempo(t: Tiempo, uid: int = Depends(actual)):
    n = db("INSERT INTO historial(usuario,tarea_id,tarea,accion) "
           "SELECT usuario,id,titulo,? FROM tareas WHERE id=? AND usuario=?",
           (f"Sesión de {t.minutos} min", t.tarea_id, uid))[2]
    if not n:
        raise HTTPException(404, "Tarea no encontrada")
    return {"ok": True}


@app.get("/api/productividad")
def productividad(uid: int = Depends(actual)):
    historial = db("SELECT tarea,accion,momento FROM historial WHERE usuario=? ORDER BY id DESC LIMIT 30", (uid,))[0]
    dias = db("SELECT date(momento) AS dia, COUNT(DISTINCT tarea_id) AS total FROM historial "
              "WHERE usuario=? AND accion='Estado: Hecho' GROUP BY dia", (uid,))[0]
    return {"historial": historial, "dias": {d["dia"]: d["total"] for d in dias}}


@app.get("/api/excel")
def excel(uid: int = Depends(actual)):
    libro = Workbook()
    hoja = libro.active
    hoja.title = "Tareas"
    claves = ["titulo", "estado", "prioridad", "categoria", "fecha"]
    hoja.append(["Título", "Estado", "Prioridad", "Categoría", "Fecha límite"])
    for t in listar(uid):
        hoja.append([t[k] for k in claves])
        for celda in hoja[hoja.max_row]:
            celda.data_type = "s"
    hoja.column_dimensions["A"].width = 40
    for letra in "BCDE":
        hoja.column_dimensions[letra].width = 16
    salida = BytesIO()
    libro.save(salida)
    return Response(salida.getvalue(),
                    media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


@app.get("/etapa3.js")
def script_etapa3():
    return FileResponse(BASE / "etapa3.js")