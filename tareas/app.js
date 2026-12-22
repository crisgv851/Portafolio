const estados = ['Pendiente', 'En curso', 'Hecho'];
let tareas = [];
try { tareas = JSON.parse(localStorage.getItem('tareas')) || []; } catch {}
const crear = (tag, texto = '') => Object.assign(document.createElement(tag), { textContent: texto });

function pintar() {
  document.getElementById('tablero').replaceChildren(...estados.map((nombre, e) => {
    const col = crear('section'), ul = crear('ul');
    col.append(crear('h2', nombre), ul);
    tareas.filter(t => t.e === e).forEach(t => {
      const li = crear('li', t.texto + ' ');
      const boton = (label, accion) => {
        const b = crear('button', label);
        b.onclick = () => { accion(); pintar(); };
        li.append(b);
      };
      if (e > 0) boton('Regresar', () => t.e--);
      if (e < 2) boton('Avanzar', () => t.e++);
      boton('Eliminar', () => tareas.splice(tareas.indexOf(t), 1));
      ul.append(li);
    });
    return col;
  }));
  try { localStorage.setItem('tareas', JSON.stringify(tareas)); } catch {}
}
document.getElementById('f').onsubmit = ev => {
  ev.preventDefault();
  const texto = document.getElementById('t').value.trim();
  if (texto) tareas.push({ texto, e: 0 });
  ev.target.reset();
  pintar();
};
pintar();
