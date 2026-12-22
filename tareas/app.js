const $ = id => document.getElementById(id);
const crear = (tag, texto = '') => Object.assign(document.createElement(tag), { textContent: texto });
const estados = ['Pendiente', 'En curso', 'Hecho'];
let token = sessionStorage.getItem('token');
let tareas = [], editando = null;

async function api(ruta, metodo = 'GET', datos) {
  const r = await fetch('/api/' + ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: datos && JSON.stringify(datos)
  });
  if (r.status === 401 && token) salir();
  if (!r.ok) {
    const e = await r.json();
    throw new Error(typeof e.detail === 'string' ? e.detail : 'Revisa los datos');
  }
  return r.status === 204 ? null : r.json();
}

function salir() {
  sessionStorage.removeItem('token');
  location.reload();
}

async function cargar() {
  tareas = await api('tareas');
  $('acceso').hidden = true;
  $('app').hidden = false;
  pintar();
}

async function cambiar(ruta, metodo, datos) {
  try {
    await api(ruta, metodo, datos);
    await cargar();
  } catch (e) {
    alert(e.message);
  }
}

function pintar() {
  const cuenta = e => tareas.filter(t => t.estado === e).length;
  const avance = tareas.length ? Math.round(cuenta('Hecho') / tareas.length * 100) : 0;
  $('stats').replaceChildren(...[['Total', tareas.length], ['Pendientes', cuenta('Pendiente')], ['En curso', cuenta('En curso')], ['Avance', avance + ' %']].map(([n, v]) => {
    const d = crear('div', n);
    d.append(crear('strong', v));
    return d;
  }));

  $('tablero').replaceChildren(...estados.map(estado => {
    const col = crear('section');
    col.className = 'col';
    col.append(crear('h2', estado));
    tareas.filter(t => t.estado === estado).forEach(t => {
      const a = crear('article');
      a.className = t.prioridad;
      a.append(crear('h3', t.titulo), crear('small', `${t.categoria} · ${t.prioridad}${t.fecha ? ' · ' + t.fecha : ''}`), crear('br'));
      const mover = crear('select');
      mover.ariaLabel = 'Estado';
      mover.append(...estados.map(e => crear('option', e)));
      mover.value = t.estado;
      mover.onchange = () => cambiar('tareas/' + t.id, 'PUT', { ...t, estado: mover.value });
      const editar = crear('button', 'Editar');
      editar.onclick = () => {
        editando = t;
        ['titulo', 'categoria', 'prioridad', 'fecha'].forEach(k => $(k).value = t[k]);
        $('guardar').textContent = 'Guardar cambios';
        $('titulo').focus();
      };
      const borrar = crear('button', 'Eliminar');
      borrar.onclick = () => confirm('¿Eliminar esta tarea?') && cambiar('tareas/' + t.id, 'DELETE');
      a.append(mover, editar, borrar);
      col.append(a);
    });
    return col;
  }));
}

$('login').onsubmit = async ev => {
  ev.preventDefault();
  try {
    const r = await api(ev.submitter?.value || 'login', 'POST', { correo: $('correo').value, clave: $('clave').value });
    token = r.token;
    sessionStorage.setItem('token', token);
    await cargar();
  } catch (e) {
    $('error').textContent = e.message;
  }
};

$('f').onsubmit = async ev => {
  ev.preventDefault();
  const datos = {
    titulo: $('titulo').value.trim(), categoria: $('categoria').value.trim() || 'General',
    prioridad: $('prioridad').value, fecha: $('fecha').value, estado: editando?.estado || 'Pendiente'
  };
  const [ruta, metodo] = editando ? ['tareas/' + editando.id, 'PUT'] : ['tareas', 'POST'];
  editando = null;
  $('guardar').textContent = 'Agregar tarea';
  ev.target.reset();
  await cambiar(ruta, metodo, datos);
};

$('salir').onclick = salir;
if (token) cargar().catch(salir);