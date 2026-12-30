const $ = id => document.getElementById(id);
const crear = (tag, texto = '') => Object.assign(document.createElement(tag), { textContent: texto });
const hoy = () => new Date().toLocaleDateString('en-CA');
const estados = ['Pendiente', 'En curso', 'Hecho'];
const campos = ['titulo', 'categoria', 'prioridad', 'fecha', 'repetir', 'recordar'];
let token = sessionStorage.getItem('token');
let tareas = [], editando = null;
let mes = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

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
  recordar();
}

async function cambiar(ruta, metodo, datos) {
  try {
    await api(ruta, metodo, datos);
    await cargar();
    return true;
  } catch (e) {
    alert(e.message);
    return false;
  }
}

function limpiar() {
  editando = null;
  $('f').reset();
  $('guardar').textContent = 'Agregar tarea';
}

function editar(t) {
  editando = t;
  campos.forEach(k => $(k).value = t[k]);
  $('subtareas').value = t.subtareas.map(s => s.nombre).join('\n');
  $('guardar').textContent = 'Guardar cambios';
  $('titulo').focus();
}

function filtradas() {
  const texto = $('buscar').value.toLowerCase();
  const p = $('fPrioridad').value, c = $('fCategoria').value;
  return tareas.filter(t => t.titulo.toLowerCase().includes(texto) && (!p || t.prioridad === p) && (!c || t.categoria === c));
}

function tarjeta(t) {
  const a = crear('article');
  a.className = t.prioridad + (t.estado !== 'Hecho' && t.fecha && t.fecha < hoy() ? ' vencida' : '');
  const info = [t.categoria, t.prioridad, t.fecha, t.repetir !== 'No' ? 'Repite: ' + t.repetir : ''].filter(Boolean);
  a.append(crear('h3', t.titulo), crear('small', info.join(', ')));

  t.subtareas.forEach((s, i) => {
    const fila = crear('label');
    const check = Object.assign(crear('input'), { type: 'checkbox', checked: s.lista });
    check.onchange = () => cambiar('tareas/' + t.id, 'PUT', {
      ...t, subtareas: t.subtareas.map((x, j) => j === i ? { ...x, lista: check.checked } : x)
    });
    fila.append(check, ' ' + s.nombre);
    a.append(fila);
  });

  const mover = crear('select');
  mover.ariaLabel = 'Estado';
  mover.append(...estados.map(e => crear('option', e)));
  mover.value = t.estado;
  mover.onchange = () => cambiar('tareas/' + t.id, 'PUT', { ...t, estado: mover.value });
  const bEditar = crear('button', 'Editar');
  bEditar.onclick = () => editar(t);
  const bBorrar = crear('button', 'Eliminar');
  bBorrar.onclick = () => {
    if (!confirm('¿Eliminar esta tarea?')) return;
    if (editando?.id === t.id) limpiar();
    cambiar('tareas/' + t.id, 'DELETE');
  };
  a.append(crear('br'), mover, bEditar, bBorrar);
  return a;
}

function pintarCalendario(lista) {
  $('mes').textContent = mes.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  const vacios = (mes.getDay() + 6) % 7;
  const total = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  const celdas = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(d => crear('strong', d));
  for (let i = 0; i < vacios; i++) celdas.push(crear('span'));
  for (let n = 1; n <= total; n++) {
    const fecha = new Date(mes.getFullYear(), mes.getMonth(), n).toLocaleDateString('en-CA');
    const celda = crear('div', n);
    celda.className = fecha === hoy() ? 'dia hoy' : 'dia';
    lista.filter(t => t.fecha === fecha).forEach(t => {
      const b = crear('button', (t.estado === 'Hecho' ? '✓ ' : '') + t.titulo);
      b.onclick = () => editar(t);
      celda.append(b);
    });
    celdas.push(celda);
  }
  $('dias').replaceChildren(...celdas);
}

function pintar() {
  const elegida = $('fCategoria').value;
  const categorias = [...new Set(tareas.map(t => t.categoria))];
  $('fCategoria').replaceChildren(new Option('Toda categoría', ''), ...categorias.map(c => new Option(c, c)));
  $('fCategoria').value = categorias.includes(elegida) ? elegida : '';

  const cuenta = e => tareas.filter(t => t.estado === e).length;
  const avance = tareas.length ? Math.round(cuenta('Hecho') / tareas.length * 100) : 0;
  $('stats').replaceChildren(...[['Total', tareas.length], ['Pendientes', cuenta('Pendiente')], ['En curso', cuenta('En curso')], ['Avance', avance + ' %']].map(([n, v]) => {
    const d = crear('div', n);
    d.append(crear('strong', v));
    return d;
  }));

  const lista = filtradas();
  $('tablero').replaceChildren(...estados.map(estado => {
    const col = crear('section');
    col.className = 'col';
    col.append(crear('h2', estado), ...lista.filter(t => t.estado === estado).map(tarjeta));
    return col;
  }));
  pintarCalendario(lista);
}

function recordar() {
  const ahora = Date.now();
  const debidas = tareas.filter(t => t.estado !== 'Hecho' && t.recordar && new Date(t.recordar).getTime() <= ahora);
  $('banner').textContent = debidas.length ? 'Recordatorio: ' + debidas.map(t => t.titulo).join(', ') : '';
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  debidas.forEach(t => {
    const clave = `aviso-${t.id}-${t.recordar}`;
    if (localStorage.getItem(clave)) return;
    new Notification('TaskFlow', { body: t.titulo });
    localStorage.setItem(clave, '1');
  });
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
  if ($('repetir').value !== 'No' && !$('fecha').value) return alert('Para repetir, elige una fecha límite.');
  const datos = Object.fromEntries(campos.map(k => [k, $(k).value.trim()]));
  datos.categoria ||= 'General';
  datos.estado = editando?.estado || 'Pendiente';
  datos.subtareas = $('subtareas').value.split('\n').map(n => n.trim()).filter(Boolean)
    .map(nombre => ({ nombre, lista: editando?.subtareas.find(s => s.nombre === nombre)?.lista || false }));
  const ok = await cambiar(editando ? 'tareas/' + editando.id : 'tareas', editando ? 'PUT' : 'POST', datos);
  if (ok) limpiar();
};

$('cancelar').onclick = limpiar;
$('salir').onclick = salir;
$('avisos').onclick = async () => {
  if ('Notification' in window) await Notification.requestPermission();
  recordar();
};
$('buscar').oninput = $('fPrioridad').onchange = $('fCategoria').onchange = pintar;
$('vista').onclick = () => {
  const verCalendario = $('calendario').hidden;
  $('calendario').hidden = !verCalendario;
  $('tablero').hidden = verCalendario;
  $('vista').textContent = verCalendario ? 'Ver tablero' : 'Ver calendario';
};
$('antes').onclick = () => { mes.setMonth(mes.getMonth() - 1); pintar(); };
$('despues').onclick = () => { mes.setMonth(mes.getMonth() + 1); pintar(); };
setInterval(recordar, 30000);
if (token) cargar().catch(salir);