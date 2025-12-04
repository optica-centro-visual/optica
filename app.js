import { initializeApp } from "https://www.gstatic.com/firebasejs/9.22.0/firebase-app.js";
import { 
  getAuth, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  onAuthStateChanged, 
  signOut 
} from "https://www.gstatic.com/firebasejs/9.22.0/firebase-auth.js";
import { 
  getFirestore, 
  collection, 
  addDoc, 
  getDocs, 
  query, 
  where, 
  orderBy, 
  serverTimestamp, 
  doc, 
  updateDoc, 
  increment,
  onSnapshot,
  runTransaction
} from "https://www.gstatic.com/firebasejs/9.22.0/firebase-firestore.js";

// === CONFIGURACIÓN FIREBASE ===
const firebaseConfig = {
  apiKey: "AIzaSyBqazHkAz-yhFd-u8DiQqUlkQs5ubiZVs8",
  authDomain: "opticasebas-f555b.firebaseapp.com",
  projectId: "opticasebas-f555b",
  storageBucket: "opticasebas-f555b.firebasestorage.app",
  messagingSenderId: "531972346728",
  appId: "1:531972346728:web:e418be7654339a91897cdd",
  measurementId: "G-TCNFTTBMGW"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const configOrdenesRef = doc(db, 'config', 'ordenes');

// --- ESTADO GLOBAL ---
let currentUserRole = null;
let productosCache = [];
let clientesCache = [];
let cartItems = [];

// --- DOM ELEMENTS ---
const authView = document.getElementById('auth-view');
const mainView = document.getElementById('main-view');
const userEmailSpan = document.getElementById('user-email');
const authMessageEl = document.getElementById('auth-message');
const navButtons = document.querySelectorAll('.nav-btn');
const sections = document.querySelectorAll('.section');

// Auth DOM
const loginEmail = document.getElementById('login-email');
const loginPass = document.getElementById('login-password');
const loginBtn = document.getElementById('loginBtn');
const regToggle = document.getElementById('registerToggle');
const regSection = document.getElementById('register-section');
const regBtn = document.getElementById('registerBtn');
const logoutBtn = document.getElementById('logoutBtn');

// Dashboard Elements
const statClientes = document.getElementById('stat-clientes');
const statProductos = document.getElementById('stat-productos');
const statCitas = document.getElementById('stat-citas');
const statVentas = document.getElementById('stat-ventas');

// --- HELPERS ---
function padLeft(num, len) { return num.toString().padStart(len, '0'); }

async function generarCodigoOrden() {
  const year = new Date().getFullYear();
  const nuevoNumero = await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(configOrdenesRef);
    let secuencia = 0;
    if (!snap.exists()) {
      secuencia = 1;
      transaction.set(configOrdenesRef, { secuencia, actualizadoEn: serverTimestamp() });
    } else {
      const data = snap.data() || {};
      secuencia = Number(data.secuencia || 0) + 1;
      transaction.update(configOrdenesRef, { secuencia, actualizadoEn: serverTimestamp() });
    }
    return secuencia;
  });
  return 'OPT-' + year + '-' + padLeft(nuevoNumero, 4);
}

function construirTicketTexto(data) {
  const fecha = (data.fecha || new Date().toISOString()).slice(0, 16).replace('T', ' ');
  const codigo = data.codigoOrden || 'SIN-CÓDIGO';
  let txt = 'CENTRO VISUAL – TICKET DE VENTA\n--------------------------\n';
  txt += 'Código: ' + codigo + '\n';
  txt += 'Fecha: ' + fecha + '\n';
  txt += 'Cliente: ' + (data.clienteNombre || 'Mostrador') + '\n';
  if (data.metodoPago) txt += 'Pago: ' + data.metodoPago + '\n';
  if (data.recetaResumen) txt += 'Receta: ' + data.recetaResumen + '\n';
  txt += '--------------------------\nProductos:\n';
  (data.items || []).forEach(item => {
    txt += '- ' + item.nombre + ' x' + item.cantidad + '  $' + item.subtotal.toFixed(2) + '\n';
  });
  txt += '--------------------------\n';
  txt += 'TOTAL: $' + Number(data.total || 0).toFixed(2) + '\n';
  txt += 'Estado: ' + (data.estado || 'en_proceso') + '\n';
  txt += '--------------------------\n¡Gracias por su compra!\n';
  return txt;
}

function abrirTicketImpresion(ticketTexto) {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write('<html><head><title>Ticket</title><style>body{font-family:monospace;padding:20px;white-space:pre-wrap;}</style></head><body><pre>' + ticketTexto.replace(/</g, '&lt;') + '</pre><script>window.print();</script></body></html>');
  w.document.close();
}

function construirEtiquetaTexto(data) {
  const codigo = data.codigoOrden || 'SIN-CÓDIGO';
  const cliente = (data.clienteNombre || 'Cliente').slice(0, 22);
  const fechaCorta = (data.fecha || new Date().toISOString()).slice(0, 10);
  return 'Centro Visual\n' + codigo + '\n' + cliente + '\nFecha: ' + fechaCorta + '\n';
}

function abrirEtiquetaImpresion(etiquetaTexto) {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write('<html><head><title>Etiqueta</title><style>@page{size:57mm auto;margin:4mm;}body{font-family:monospace;font-size:11px;margin:0;}pre{white-space:pre-wrap;}</style></head><body><pre>' + etiquetaTexto.replace(/</g, '&lt;') + '</pre><script>window.print();</script></body></html>');
  w.document.close();
}

// --- AUTH LOGIC ---
if (regToggle) regToggle.onclick = () => regSection.classList.toggle('hidden');

if (loginBtn) {
    loginBtn.onclick = async () => {
        try {
            await signInWithEmailAndPassword(auth, loginEmail.value, loginPass.value);
        } catch (e) {
            authMessageEl.textContent = "Error: " + e.message;
        }
    };
}

if (regBtn) {
    regBtn.onclick = async () => {
        const email = document.getElementById('reg-email').value;
        const pass = document.getElementById('reg-password').value;
        const nombre = document.getElementById('reg-nombre').value;
        const rol = document.getElementById('reg-rol').value;
        try {
            const cred = await createUserWithEmailAndPassword(auth, email, pass);
            await addDoc(collection(db, 'usuarios'), {
                uid: cred.user.uid,
                email,
                nombre,
                rol,
                creadoEn: serverTimestamp()
            });
            authMessageEl.textContent = "Usuario creado. Accediendo...";
        } catch (e) {
            authMessageEl.textContent = "Error registro: " + e.message;
        }
    };
}

if (logoutBtn) logoutBtn.onclick = () => signOut(auth);

onAuthStateChanged(auth, async (user) => {
    if (user) {
        authView.classList.remove('active');
        mainView.classList.add('active');
        logoutBtn.style.display = 'block';
        userEmailSpan.textContent = user.email;
        loadUserRoleAndInit(user);
    } else {
        authView.classList.add('active');
        mainView.classList.remove('active');
        logoutBtn.style.display = 'none';
        userEmailSpan.textContent = '';
    }
});

async function loadUserRoleAndInit(user) {
  currentUserRole = 'vendedor'; 
  try {
    const qUsuarios = query(collection(db, 'usuarios'), where('uid', '==', user.uid));
    const snap = await getDocs(qUsuarios);
    if (!snap.empty) {
      const data = snap.docs[0].data();
      if (data.rol) currentUserRole = data.rol;
    }
  } catch (err) { console.error(err); }
  
  applyRoleUI(currentUserRole);
  subscribeToData();
}

function applyRoleUI(role) {
  const rolePermissions = {
    gerente: ['dashboard', 'clientes', 'productos', 'citas', 'recetas', 'pos', 'taller', 'reportes', 'garantias'],
    vendedor: ['dashboard', 'clientes', 'productos', 'citas', 'pos', 'taller', 'reportes', 'garantias'],
    optometrista: ['dashboard', 'clientes', 'citas', 'recetas', 'taller']
  };
  const allowed = rolePermissions[role] || rolePermissions['vendedor'];
  navButtons.forEach(btn => {
    btn.style.display = allowed.includes(btn.dataset.section) ? 'block' : 'none';
  });
}

// --- NAVIGATION ---
navButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        navButtons.forEach(b => b.classList.remove('active'));
        sections.forEach(s => s.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('section-' + btn.dataset.section).classList.add('active');
    });
});

// --- DATA SUBSCRIPTIONS ---
function subscribeToData() {
    // Clientes
    onSnapshot(query(collection(db, 'clientes'), orderBy('creadoEn', 'desc')), (snap) => {
        const list = document.getElementById('clientes-list');
        list.innerHTML = '';
        clientesCache = [];
        const s1 = document.getElementById('rec-clienteId');
        const s2 = document.getElementById('pos-clienteId');
        s1.innerHTML = '<option value="">-- Seleccionar --</option>';
        s2.innerHTML = '<option value="">-- Seleccionar --</option>';

        snap.forEach(d => {
            const c = d.data();
            clientesCache.push({id: d.id, ...c});
            const li = document.createElement('li');
            li.innerHTML = '<strong>' + c.nombre + '</strong> <small>(' + (c.telefono || '-') + ')</small>';
            list.appendChild(li);
            [s1, s2].forEach(sel => {
                const opt = document.createElement('option');
                opt.value = d.id;
                opt.textContent = c.nombre;
                sel.appendChild(opt);
            });
        });
        statClientes.textContent = snap.size;
    });

    // Productos
    onSnapshot(query(collection(db, 'productos'), orderBy('nombre')), (snap) => {
        const list = document.getElementById('productos-list');
        list.innerHTML = '';
        productosCache = [];
        snap.forEach(d => {
            const p = d.data();
            productosCache.push({id: d.id, ...p});
            const li = document.createElement('li');
            li.innerHTML = '<div>' + p.nombre + ' <small>(' + p.stock + ')</small></div><strong>$' + p.precio + '</strong>';
            list.appendChild(li);
        });
        statProductos.textContent = snap.size;
    });

    // Citas
    onSnapshot(query(collection(db, 'citas'), orderBy('fecha')), (snap) => {
        const list = document.getElementById('citas-list');
        list.innerHTML = '';
        let hoyCount = 0;
        const hoyStr = new Date().toISOString().slice(0,10);
        snap.forEach(d => {
            const c = d.data();
            if (c.fecha && c.fecha.startsWith(hoyStr)) hoyCount++;
            const li = document.createElement('li');
            li.innerHTML = '<strong>' + new Date(c.fecha).toLocaleString() + '</strong> - ' + c.clienteNombre;
            list.appendChild(li);
        });
        statCitas.textContent = hoyCount;
    });

    // Ordenes
    onSnapshot(query(collection(db, 'ordenes'), orderBy('creadoEn', 'desc')), (snap) => {
        const list = document.getElementById('pos-ventas-list');
        if(list) list.innerHTML = '';
        renderTallerBoard(snap);
        let ventasHoy = 0;
        const hoyStr = new Date().toISOString().slice(0,10);
        const filtro = document.getElementById('pos-filtroEstado').value;

        snap.forEach(d => {
            const o = d.data();
            const docId = d.id;
            if (o.fecha && o.fecha.startsWith(hoyStr)) ventasHoy++;
            if (filtro !== 'todos' && o.estado !== filtro) return;

            if(list) {
                const li = document.createElement('li');
                const codigo = o.codigoOrden || 'N/A';
                const divAcciones = document.createElement('div');
                divAcciones.className = 'venta-actions';
                
                const selEst = document.createElement('select');
                selEst.className = 'btn-mini';
                ['en_proceso','listo','entregado','cancelado'].forEach(e => {
                    const opt = document.createElement('option');
                    opt.value = e;
                    opt.textContent = e;
                    selEst.appendChild(opt);
                });
                selEst.value = o.estado || 'en_proceso';
                selEst.onchange = async () => {
                    await updateDoc(doc(db, 'ordenes', docId), { estado: selEst.value });
                };
                
                const btnTicket = document.createElement('button');
                btnTicket.className = 'btn-mini';
                btnTicket.textContent = 'Ticket';
                btnTicket.onclick = () => abrirTicketImpresion(o.ticketTexto || '');

                const btnTag = document.createElement('button');
                btnTag.className = 'btn-mini';
                btnTag.textContent = 'Etiqueta';
                btnTag.onclick = () => abrirEtiquetaImpresion(construirEtiquetaTexto(o));

                divAcciones.append(selEst, btnTicket, btnTag);
                li.innerHTML = '<div><strong>' + codigo + '</strong> - ' + o.clienteNombre + '<br>$' + o.total + '</div>';
                li.appendChild(divAcciones);
                list.appendChild(li);
            }
        });
        statVentas.textContent = ventasHoy;
    });
    
    // Recetas
    onSnapshot(query(collection(db, 'recetas'), orderBy('creadoEn', 'desc')), (snap) => {
        const list = document.getElementById('recetas-list');
        list.innerHTML = '';
        snap.forEach(d => {
            const r = d.data();
            const li = document.createElement('li');
            li.textContent = (r.fecha||'') + ' - ' + r.clienteNombre;
            list.appendChild(li);
        });
    });

    // Garantías
    onSnapshot(query(collection(db, 'garantias'), orderBy('creadoEn', 'desc')), (snap) => {
        const list = document.getElementById('garantias-list');
        list.innerHTML = '';
        snap.forEach(d => {
            const g = d.data();
            const li = document.createElement('li');
            li.innerHTML = <div><strong></strong> ()<br><small> - Vence: </small></div>;
            list.appendChild(li);
        });
    });
}

// Filtro POS
document.getElementById('pos-filtroEstado').addEventListener('change', () => {
    // Se reactivaría con lógica local o re-snapshot
});

// --- LOGIC FORMS ---
// Cliente con Historia Clínica
document.getElementById('saveClienteBtn').onclick = async () => {
    const nombre = document.getElementById('cliente-nombre').value;
    if(!nombre) return;
    await addDoc(collection(db, 'clientes'), {
        nombre,
        telefono: document.getElementById('cliente-telefono').value,
        correo: document.getElementById('cliente-correo').value,
        fechaNacimiento: document.getElementById('cliente-fechaNacimiento').value,
        historiaClinica: document.getElementById('cliente-historia').value,
        creadoEn: serverTimestamp()
    });
    document.getElementById('clientes-message').textContent = "Guardado.";
};

document.getElementById('saveProductoBtn').onclick = async () => {
    const nombre = document.getElementById('prod-nombre').value;
    if(!nombre) return;
    await addDoc(collection(db, 'productos'), {
        nombre,
        codigo: document.getElementById('prod-codigo').value,
        categoria: document.getElementById('prod-categoria').value,
        precio: Number(document.getElementById('prod-precio').value),
        costo: Number(document.getElementById('prod-costo').value),
        stock: Number(document.getElementById('prod-stock').value),
        creadoEn: serverTimestamp()
    });
    document.getElementById('productos-message').textContent = "Guardado.";
};

document.getElementById('saveCitaBtn').onclick = async () => {
    const cliente = document.getElementById('cita-clienteNombre').value;
    if(!cliente) return;
    await addDoc(collection(db, 'citas'), {
        clienteNombre: cliente,
        tipo: document.getElementById('cita-tipo').value,
        fecha: document.getElementById('cita-fecha').value,
        notas: document.getElementById('cita-notas').value,
        creadoEn: serverTimestamp()
    });
    document.getElementById('citas-message').textContent = "Agendado.";
};

document.getElementById('saveRecetaBtn').onclick = async () => {
    const cid = document.getElementById('rec-clienteId').value;
    if(!cid) return;
    const cli = clientesCache.find(c=>c.id===cid);
    await addDoc(collection(db, 'recetas'), {
        clienteId: cid,
        clienteNombre: cli?cli.nombre:'',
        optometrista: document.getElementById('rec-optometrista').value,
        fecha: document.getElementById('rec-fecha').value,
        esferaOD: document.getElementById('rec-esfera-od').value,
        cilindroOD: document.getElementById('rec-cilindro-od').value,
        ejeOD: document.getElementById('rec-eje-od').value,
        esferaOI: document.getElementById('rec-esfera-oi').value,
        cilindroOI: document.getElementById('rec-cilindro-oi').value,
        ejeOI: document.getElementById('rec-eje-oi').value,
        addOD: document.getElementById('rec-add-od').value,
        addOI: document.getElementById('rec-add-oi').value,
        dp: document.getElementById('rec-dp').value,
        notas: document.getElementById('rec-notas').value,
        creadoEn: serverTimestamp()
    });
    document.getElementById('recetas-message').textContent = "Guardada.";
}

// POS Logica
document.getElementById('pos-addItemBtn').onclick = () => {
    const search = document.getElementById('pos-buscarProducto').value.toLowerCase();
    const prod = productosCache.find(p => p.nombre.toLowerCase().includes(search) || p.codigo == search);
    if (prod) {
        const cant = Number(document.getElementById('pos-cantidad').value);
        cartItems.push({ ...prod, cantidad: cant, subtotal: prod.precio * cant });
        renderCart();
    }
};

function renderCart() {
    const list = document.getElementById('pos-cart-list');
    list.innerHTML = '';
    let total = 0;
    cartItems.forEach(i => {
        total += i.subtotal;
        list.innerHTML += '<li>' + i.nombre + ' x' + i.cantidad + ' ($' + i.subtotal + ')</li>';
    });
    document.getElementById('pos-total').textContent = '$' + total;
}

document.getElementById('pos-saveVentaBtn').onclick = async () => {
    if (cartItems.length === 0) return;
    for (const item of cartItems) {
        const p = productosCache.find(x => x.id === item.id);
        if(!p || p.stock < item.cantidad) {
            alert("Stock insuficiente para: " + item.nombre);
            return;
        }
    }
    const codigo = await generarCodigoOrden();
    const total = cartItems.reduce((acc, i) => acc + i.subtotal, 0);
    const cid = document.getElementById('pos-clienteId').value;
    const cname = cid ? (clientesCache.find(c=>c.id===cid)?.nombre) : (document.getElementById('pos-clienteNombre').value || 'Mostrador');

    const ventaData = {
        codigoOrden: codigo,
        clienteId: cid,
        clienteNombre: cname,
        recetaResumen: document.getElementById('pos-recetaResumen').value,
        metodoPago: document.getElementById('pos-metodoPago').value,
        items: cartItems,
        total,
        estado: 'en_proceso',
        fecha: new Date().toISOString(),
        creadoEn: serverTimestamp()
    };
    ventaData.ticketTexto = construirTicketTexto(ventaData);

    await addDoc(collection(db, 'ordenes'), ventaData);
    for (const item of cartItems) {
        await updateDoc(doc(db, 'productos', item.id), { stock: increment(-item.cantidad) });
    }
    cartItems = [];
    renderCart();
    document.getElementById('pos-message').textContent = "Venta OK: " + codigo;
};

// Garantías Logic
document.getElementById('saveGarantiaBtn').onclick = async () => {
    const orden = document.getElementById('gar-orden').value;
    if(!orden) return;
    await addDoc(collection(db, 'garantias'), {
        codigoOrden: orden,
        tipoLente: document.getElementById('gar-tipo-lente').value,
        motivo: document.getElementById('gar-motivo').value,
        fechaFin: document.getElementById('gar-fecha-fin').value,
        detalles: document.getElementById('gar-detalles').value,
        creadoEn: serverTimestamp()
    });
    document.getElementById('gar-message').textContent = "Garantía registrada.";
};

// Taller Board
function renderTallerBoard(snap) {
    const board = document.getElementById('taller-board');
    if(!board) return;
    board.innerHTML = '';
    const states = ['en_proceso', 'listo', 'entregado', 'cancelado'];
    states.forEach(state => {
        const col = document.createElement('div');
        col.className = 'taller-column';
        col.innerHTML = '<h3>' + state.toUpperCase().replace('_',' ') + '</h3>';
        snap.forEach(d => {
            const o = d.data();
            if (o.estado === state) {
                const card = document.createElement('div');
                card.className = 'taller-card';
                card.innerHTML = '<strong>' + o.codigoOrden + '</strong><br>' + o.clienteNombre;
                col.appendChild(card);
            }
        });
        board.appendChild(col);
    });
}

// Reportes
document.getElementById('rep-generarBtn').onclick = async () => {
    const desde = document.getElementById('rep-desde').value;
    const hasta = document.getElementById('rep-hasta').value;
    const estado = document.getElementById('rep-estado').value;
    const q = query(collection(db, 'ordenes'), orderBy('fecha', 'desc'));
    const snap = await getDocs(q);
    let total = 0, count = 0;
    const list = document.getElementById('rep-lista');
    list.innerHTML = '';
    snap.forEach(d => {
        const o = d.data();
        const f = o.fecha.slice(0,10);
        if(desde && f < desde) return;
        if(hasta && f > hasta) return;
        if(estado !== 'todos' && o.estado !== estado) return;
        total += o.total;
        count++;
        list.innerHTML += '<li>' + f + ' | ' + o.codigoOrden + ' | $' + o.total + '</li>';
    });
    document.getElementById('rep-resumen').innerHTML = '<p>Total: $' + total.toFixed(2) + '</p><p>Ventas: ' + count + '</p>';
};

