const $ = id => document.getElementById(id);
const pesos = n => n.toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
let gastos = [];
try { gastos = JSON.parse(localStorage.getItem('gastos')) || []; } catch {}

function pintar() {
  $('lista').replaceChildren(...gastos.map((g, i) => {
    const li = document.createElement('li');
    li.textContent = `${g.d} (${g.c}): ${pesos(g.v)} `;
    const b = document.createElement('button');
    b.textContent = 'Eliminar';
    b.onclick = () => { gastos.splice(i, 1); pintar(); };
    li.append(b);
    return li;
  }));
  $('total').textContent = 'Total: ' + pesos(gastos.reduce((s, g) => s + g.v, 0));
  try { localStorage.setItem('gastos', JSON.stringify(gastos)); } catch {}
}
$('f').onsubmit = e => {
  e.preventDefault();
  const d = $('d').value.trim();
  if (!d) return;
  gastos.push({ d, v: Number($('v').value), c: $('c').value });
  e.target.reset();
  pintar();
};
pintar();
