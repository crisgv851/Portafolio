const panel = crear('section');
panel.id = 'extra';
panel.innerHTML = `
  <div class="caja" id="reloj-caja">
    <h2>Temporizador</h2>
    <select id="tareaTiempo" aria-label="Tarea"></select>
    <input id="minutos" type="number" min="1" max="180" value="25" aria-label="Minutos">
    <p id="reloj">25:00</p>
    <button id="iniciar">Iniciar</button>
  </div>
  <div class="caja"><h2>Completadas en 7 días</h2><div id="grafica"></div></div>
  <div class="caja"><h2>Historial</h2><ul id="historial"></ul></div>
  <div id="exportar"><button id="excel">Exportar a Excel</button> <button id="pdf">Guardar como PDF</button></div>`;
$('app').append(panel);

let intervalo = null;

async function refrescar() {
  const elegida = $('tareaTiempo').value;
  $('tareaTiempo').replaceChildren(...tareas.filter(t => t.estado !== 'Hecho').map(t => new Option(t.titulo, t.id)));
  if ([...$('tareaTiempo').options].some(o => o.value === elegida)) $('tareaTiempo').value = elegida;

  const datos = await api('productividad');
  const dias = [...Array(7)].map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    return d.toLocaleDateString('en-CA');
  });
  const maximo = Math.max(1, ...dias.map(d => datos.dias[d] || 0));
  $('grafica').replaceChildren(...dias.map(d => {
    const fila = crear('div', `${d.slice(5)}: ${datos.dias[d] || 0} `);
    fila.append(Object.assign(crear('progress'), { max: maximo, value: datos.dias[d] || 0 }));
    return fila;
  }));
  $('historial').replaceChildren(...datos.historial.map(h => crear('li', `${h.momento}: ${h.accion} (${h.tarea})`)));
}

const pintarBase = pintar;
pintar = () => { pintarBase(); refrescar().catch(console.error); };

function detener() {
  clearInterval(intervalo);
  intervalo = null;
  $('iniciar').textContent = 'Iniciar';
}

$('iniciar').onclick = () => {
  if (intervalo) return detener();
  const id = Number($('tareaTiempo').value);
  const minutos = Number($('minutos').value);
  if (!id || !Number.isInteger(minutos) || minutos < 1 || minutos > 180) return alert('Elige una tarea y entre 1 y 180 minutos.');
  const fin = Date.now() + minutos * 60000;
  const tic = async () => {
    const s = Math.max(0, Math.ceil((fin - Date.now()) / 1000));
    $('reloj').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (s) return;
    detener();
    try {
      await api('tiempo', 'POST', { tarea_id: id, minutos });
      await refrescar();
      alert('¡Sesión terminada!');
    } catch (e) {
      alert(e.message);
    }
  };
  intervalo = setInterval(tic, 500);
  $('iniciar').textContent = 'Cancelar';
  tic();
};

$('excel').onclick = async () => {
  const r = await fetch('/api/excel', { headers: { Authorization: 'Bearer ' + token } });
  if (!r.ok) return alert('No se pudo exportar. Vuelve a iniciar sesión.');
  const url = URL.createObjectURL(await r.blob());
  Object.assign(crear('a'), { href: url, download: 'tareas.xlsx' }).click();
  URL.revokeObjectURL(url);
};

$('pdf').onclick = () => {
  const w = window.open('', '_blank');
  if (!w) return alert('Permite las ventanas emergentes para crear el PDF.');

  const tabla = crear('table');
  tabla.style.cssText = 'width:100%;border-collapse:collapse';
  const fila = (valores, tag) => {
    const tr = crear('tr');
    valores.forEach(v => {
      const celda = crear(tag, v);
      celda.style.cssText = 'border:1px solid #999;padding:6px;text-align:left';
      tr.append(celda);
    });
    tabla.append(tr);
  };

  fila(['Tarea', 'Estado', 'Prioridad', 'Categoría', 'Fecha límite'], 'th');
  tareas.forEach(t => fila([t.titulo, t.estado, t.prioridad, t.categoria, t.fecha || 'Sin fecha'], 'td'));
  const hechas = tareas.filter(t => t.estado === 'Hecho').length;

  w.document.title = 'Reporte de tareas';
  w.document.body.style.fontFamily = 'system-ui, sans-serif';
  w.document.body.append(
    crear('h1', 'Reporte de tareas'),
    crear('p', `Fecha: ${hoy()}. Completadas: ${hechas} de ${tareas.length}.`),
    tabla
  );
  w.focus();
  w.print();
};

if (token) refrescar().catch(console.error);