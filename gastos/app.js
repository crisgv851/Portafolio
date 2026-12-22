const $ = id => document.getElementById(id);
const pesos = n => n.toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const crear = (tag, texto = '') => Object.assign(document.createElement(tag), { textContent: texto });
const hoy = () => new Date().toLocaleDateString('en-CA');
const sumar = lista => lista.reduce((s, g) => s + g.v, 0);
let gastos = [];
let editando = null;
try {
  gastos = JSON.parse(localStorage.getItem('gastos')) || [];
  $('presupuesto').value = localStorage.getItem('presupuesto') || '';
} catch {}

const visibles = () => gastos.filter(g => g.d.toLowerCase().includes($('buscar').value.toLowerCase()));

function guardar() {
  try {
    localStorage.setItem('gastos', JSON.stringify(gastos));
    localStorage.setItem('presupuesto', $('presupuesto').value);
  } catch {}
}

function pintar() {
  const datos = visibles();
  const total = sumar(datos);
  const mes = sumar(gastos.filter(g => g.f?.startsWith(hoy().slice(0, 7))));
  const tope = Number($('presupuesto').value);
  let aviso = '';
  if (tope) aviso = mes > tope ? ` · Te pasaste este mes por ${pesos(mes - tope)}` : ` · Disponible este mes: ${pesos(tope - mes)}`;
  $('total').textContent = 'Total: ' + pesos(total) + aviso;

  const porCategoria = {};
  datos.forEach(g => porCategoria[g.c] = (porCategoria[g.c] || 0) + g.v);
  $('resumen').replaceChildren(...Object.entries(porCategoria).map(([c, v]) => {
    const fila = crear('div', `${c}: ${pesos(v)}`);
    fila.append(Object.assign(crear('progress'), { max: total, value: v }));
    return fila;
  }));

  $('lista').replaceChildren(...datos.map(g => {
    const li = crear('li', `${g.f || 'Sin fecha'} · ${g.d} (${g.c}): ${pesos(g.v)} `);
    const editar = crear('button', 'Editar');
    editar.onclick = () => {
      editando = g;
      $('d').value = g.d;
      $('v').value = g.v;
      $('c').value = g.c;
      $('fecha').value = g.f || hoy();
      $('guardar').textContent = 'Guardar cambios';
    };
    const borrar = crear('button', 'Eliminar');
    borrar.onclick = () => {
      gastos.splice(gastos.indexOf(g), 1);
      if (editando === g) limpiar();
      guardar();
      pintar();
    };
    li.append(editar, borrar);
    return li;
  }));
}

function limpiar() {
  editando = null;
  $('f').reset();
  $('fecha').value = hoy();
  $('guardar').textContent = 'Agregar';
}

$('f').onsubmit = e => {
  e.preventDefault();
  const d = $('d').value.trim();
  if (!d) return;
  const nuevo = { d, v: Number($('v').value), c: $('c').value, f: $('fecha').value };
  if (editando) Object.assign(editando, nuevo);
  else gastos.push(nuevo);
  limpiar();
  guardar();
  pintar();
};

$('buscar').oninput = pintar;
$('presupuesto').oninput = () => { guardar(); pintar(); };

$('exportar').onclick = () => {
  const limpio = t => `"${String(t).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const filas = [['Fecha', 'Descripción', 'Categoría', 'Valor'], ...visibles().map(g => [g.f || '', g.d, g.c, g.v])];
  const csv = '\uFEFF' + filas.map(f => f.map(limpio).join(';')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  Object.assign(crear('a'), { href: url, download: 'gastos.csv' }).click();
  URL.revokeObjectURL(url);
};

limpiar();
pintar();