import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { FiSearch, FiShoppingCart, FiTrash2, FiPlus, FiMinus, FiUser, FiClock, FiPrinter, FiCamera, FiX, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import toast from 'react-hot-toast';
import {
  getProductos,
  getCategorias,
  getProductosPorCategoria,
  buscarProductos,
  getProductoPorCodigo,
  registrarVenta,
  buscarClientes,
} from '../services/api';

function formatMoney(n) { return `$${Number(n).toFixed(2)}`; }

const CAT_EMOJI = { 'bebidas':'🥤','botanas':'🍿','lacteos':'🥛','lácteos':'🥛','abarrotes':'🛒','limpieza':'🧹','higiene personal':'🧴','higiene':'🧴','panaderia':'🍞','panadería':'🍞','frutas y verduras':'🥬','frutas':'🥬','verduras':'🥬' };
const CAT_COLOR = { 'bebidas':'#2196F3','botanas':'#FF9800','lacteos':'#00BCD4','lácteos':'#00BCD4','abarrotes':'#795548','limpieza':'#4CAF50','higiene personal':'#E91E63','higiene':'#E91E63','panaderia':'#FF5722','panadería':'#FF5722','frutas y verduras':'#8BC34A','frutas':'#8BC34A','verduras':'#8BC34A' };
function getEmoji(c) { return c ? CAT_EMOJI[c.toLowerCase()] || '📦' : '📦'; }
function getColor(c) { return c ? CAT_COLOR[c.toLowerCase()] || '#9E9E9E' : '#9E9E9E'; }

export default function PuntoDeVenta() {
  const location = useLocation();
  const [allProducts, setAllProducts] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [selectedCat, setSelectedCat] = useState(null);
  const [filteredProducts, setFilteredProducts] = useState([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const searchRef = useRef(null);
  const keystrokeTimes = useRef([]);
  const barcodeBuffer = useRef('');
  const [cart, setCart] = useState([]);
  const [metodo, setMetodo] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [showClientModal, setShowClientModal] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [clients, setClients] = useState([]);
  const [selectedClient, setSelectedClient] = useState(null);
  const [loadingClients, setLoadingClients] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [historial, setHistorial] = useState([]);
  const [showHistorial, setShowHistorial] = useState(false);
  const [cambio, setCambio] = useState(0);
  const [recibido, setRecibido] = useState('');
  const [showScanner, setShowScanner] = useState(false);
  const videoRef = useRef(null);
  const scannerStreamRef = useRef(null);
  const scanIntervalRef = useRef(null);
  const [showMobileCart, setShowMobileCart] = useState(false);
  const [currentPage, setCurrentPage] = useState(0);
  const ITEMS_PER_PAGE = 28; // 4 rows x 7 columns max

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [prods, cats] = await Promise.all([getProductos(), getCategorias()]);
        setAllProducts(Array.isArray(prods) ? prods : []);
        setCategorias(Array.isArray(cats) ? cats : []);
        setFilteredProducts(Array.isArray(prods) ? prods : []);
      } catch { toast.error('Error cargando productos'); }
      finally { setLoading(false); }
    }
    load();
  }, []);

  useEffect(() => {
    if (location.state?.scanCode) {
      handleBarcodeScan(location.state.scanCode);
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  useEffect(() => { searchRef.current?.focus(); }, []);

  useEffect(() => {
    let r = allProducts;
    if (selectedCat) r = r.filter(p => p.categoria?.id === selectedCat);
    if (query.trim()) {
      const q = query.toLowerCase();
      r = r.filter(p => p.nombre?.toLowerCase().includes(q) || p.codigoBarras?.includes(q));
    }
    setFilteredProducts(r);
    setCurrentPage(0);
  }, [selectedCat, query, allProducts]);

  function handleSearchKeyDown(e) {
    const now = Date.now();
    if (e.key === 'Enter') {
      e.preventDefault();
      const buf = barcodeBuffer.current;
      const times = keystrokeTimes.current;
      if (buf.length >= 4 && times.length >= 4) {
        let allFast = true;
        for (let i = 1; i < times.length; i++) {
          if (times[i] - times[i - 1] > 100) { allFast = false; break; }
        }
        if (allFast) {
          handleBarcodeScan(buf);
          setQuery('');
          barcodeBuffer.current = '';
          keystrokeTimes.current = [];
          return;
        }
      }
      if (/^\d+$/.test(query.trim()) && query.trim().length >= 4) {
        handleBarcodeScan(query.trim());
        setQuery('');
      }
      barcodeBuffer.current = '';
      keystrokeTimes.current = [];
      return;
    }
    if (/^\d$/.test(e.key)) {
      barcodeBuffer.current += e.key;
      keystrokeTimes.current.push(now);
    } else if (e.key.length === 1) {
      barcodeBuffer.current = '';
      keystrokeTimes.current = [];
    }
  }

  async function handleBarcodeScan(code) {
    try {
      const p = await getProductoPorCodigo(code);
      if (p && p.id) { addToCart(p); toast.success(p.nombre + ' agregado'); }
      else toast.error('Producto no encontrado');
    } catch { toast.error('Producto no encontrado'); }
  }

  async function startCameraScanner() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } }
      });
      scannerStreamRef.current = stream;
      setShowScanner(true);
      setTimeout(() => {
        if (videoRef.current) { videoRef.current.srcObject = stream; videoRef.current.play(); startBarcodeDetection(); }
      }, 300);
    } catch { toast.error('No se pudo acceder a la camara'); }
  }

  function startBarcodeDetection() {
    if (!('BarcodeDetector' in window)) { toast.error('Tu navegador no soporta escaneo. Usa Chrome.'); stopCameraScanner(); return; }
    const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39'] });
    scanIntervalRef.current = setInterval(async () => {
      if (!videoRef.current || videoRef.current.readyState < 2) return;
      try {
        const bc = await det.detect(videoRef.current);
        if (bc.length > 0) { stopCameraScanner(); handleBarcodeScan(bc[0].rawValue); }
      } catch {}
    }, 250);
  }

  function stopCameraScanner() {
    if (scanIntervalRef.current) { clearInterval(scanIntervalRef.current); scanIntervalRef.current = null; }
    if (scannerStreamRef.current) { scannerStreamRef.current.getTracks().forEach(t => t.stop()); scannerStreamRef.current = null; }
    setShowScanner(false);
  }

  function addToCart(producto) {
    const ex = cart.find(i => i.producto.id === producto.id);
    if (ex) {
      if (ex.cantidad >= producto.stock) { toast.error('Solo hay ' + producto.stock + ' en stock'); return; }
      setCart(p => p.map(i => i.producto.id === producto.id ? { ...i, cantidad: i.cantidad + 1 } : i));
    } else {
      if (producto.stock <= 0) { toast.error(producto.nombre + ' sin stock'); return; }
      setCart(p => [...p, { producto, cantidad: 1, precioUnitario: producto.precioVenta ?? producto.precio ?? 0 }]);
    }
  }

  function updateQty(pid, d) {
    if (d > 0) {
      const it = cart.find(i => i.producto.id === pid);
      if (it && it.cantidad >= it.producto.stock) { toast.error('Solo hay ' + it.producto.stock + ' en stock'); return; }
    }
    setCart(p => p.map(i => i.producto.id === pid ? { ...i, cantidad: i.cantidad + d } : i).filter(i => i.cantidad > 0));
  }

  function removeFromCart(pid) { setCart(p => p.filter(i => i.producto.id !== pid)); }

  const total = cart.reduce((s, i) => s + i.cantidad * i.precioUnitario, 0);
  const itemCount = cart.reduce((s, i) => s + i.cantidad, 0);

  function handleMetodo(m) {
    if (m === 'FIADO') { setMetodo('FIADO'); setShowClientModal(true); loadClients(''); }
    else { setMetodo(m); setSelectedClient(null); }
  }

  async function loadClients(s) {
    try { setLoadingClients(true); const r = await buscarClientes(s); setClients(Array.isArray(r.data) ? r.data : r.data?.content ?? []); }
    catch { setClients([]); }
    finally { setLoadingClients(false); }
  }

  function selectClient(c) {
    setSelectedClient(c);
    setShowClientModal(false);
    setClientSearch('');
    toast.success('Cliente: ' + c.nombre);
  }

  function imprimirTicket(cartItems, totalV, metodoP, cambioV) {
    const now = new Date();
    const fecha = now.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const hora = now.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
    let lineas = '';
    cartItems.forEach(i => {
      const n = i.producto.nombre.length > 20 ? i.producto.nombre.substring(0, 20) + '...' : i.producto.nombre;
      const s = (i.cantidad * i.precioUnitario).toFixed(2);
      lineas += '<tr><td>' + n + '</td><td style="text-align:center">' + i.cantidad + '</td><td style="text-align:right">$' + Number(i.precioUnitario).toFixed(2) + '</td><td style="text-align:right">$' + s + '</td></tr>';
    });
    const mt = metodoP === 'EFECTIVO' ? 'Efectivo' : metodoP === 'TARJETA' ? 'Tarjeta' : 'Fiado';
    const ch = metodoP === 'EFECTIVO' && cambioV !== null
      ? '<p style="margin:2px 0"><strong>Recibido:</strong> $' + (totalV + cambioV).toFixed(2) + '</p><p style="margin:2px 0"><strong>Cambio:</strong> $' + cambioV.toFixed(2) + '</p>'
      : '';
    const html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Ticket</title><style>@media print{@page{margin:0;size:80mm auto}body{margin:0}}body{font-family:"Courier New",monospace;font-size:12px;width:280px;margin:20px auto;color:#000}.header{text-align:center;border-bottom:1px dashed #000;padding-bottom:8px;margin-bottom:8px}.header h2{margin:0;font-size:16px}.header p{margin:2px 0;font-size:11px}table{width:100%;border-collapse:collapse;margin:8px 0}th{border-bottom:1px dashed #000;padding:2px 0;font-size:11px;text-align:left}td{padding:3px 0;font-size:11px}.total-section{border-top:1px dashed #000;padding-top:8px;margin-top:8px}.total-line{display:flex;justify-content:space-between;font-size:16px;font-weight:bold;margin:4px 0}.footer{text-align:center;border-top:1px dashed #000;padding-top:8px;margin-top:8px;font-size:11px}</style></head><body><div class="header"><h2>ABARROTES LIRIOS</h2><p>' + fecha + ' - ' + hora + '</p></div><table><thead><tr><th>Producto</th><th style="text-align:center">Cant</th><th style="text-align:right">P.U.</th><th style="text-align:right">Subt</th></tr></thead><tbody>' + lineas + '</tbody></table><div class="total-section"><div class="total-line"><span>TOTAL:</span><span>$' + totalV.toFixed(2) + '</span></div><p style="margin:2px 0"><strong>Pago:</strong> ' + mt + '</p>' + ch + '</div><div class="footer"><p>Gracias por su compra!</p><p>Vuelva pronto</p></div></body></html>';
    let iframe = document.getElementById('ticket-print-frame');
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.id = 'ticket-print-frame';
      iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:none;';
      document.body.appendChild(iframe);
    }
    const d = iframe.contentWindow.document;
    d.open(); d.write(html); d.close();
    setTimeout(() => { try { iframe.contentWindow.print(); } catch {} }, 300);
  }

  function safePrint(c, t, m, ch) {
    try { imprimirTicket(c, t, m, ch); }
    catch { toast('Ticket no disponible', { icon: '🖨️' }); }
  }

  async function handleCobrar() {
    if (cart.length === 0 || !metodo) return;
    if (metodo === 'FIADO' && !selectedClient) {
      toast.error('Selecciona un cliente');
      setShowClientModal(true);
      loadClients('');
      return;
    }
    const vd = {
      metodoPago: metodo, total,
      detalles: cart.map(i => ({
        producto: { id: i.producto.id },
        cantidad: i.cantidad,
        precioUnitario: i.precioUnitario,
        subtotal: i.cantidad * i.precioUnitario,
      })),
    };
    if (metodo === 'FIADO' && selectedClient) vd.cliente = { id: selectedClient.id };
    try {
      setSubmitting(true);
      await registrarVenta(vd);
      toast.success('Venta registrada — ' + formatMoney(total), { duration: 3000, icon: '✅', style: { fontSize: 18, fontWeight: 600 } });
      const sc = [...cart]; const st = total; const sm = metodo; const now = new Date();
      const vh = {
        id: Date.now(),
        fecha: now.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' }),
        hora: now.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }),
        items: sc, total: st, metodo: sm,
        cambio: metodo === 'EFECTIVO' && recibido && parseFloat(recibido) > total ? parseFloat(recibido) - total : null,
        recibido: metodo === 'EFECTIVO' && recibido ? parseFloat(recibido) : null,
      };
      setHistorial(p => [vh, ...p].slice(0, 50));
      safePrint(sc, st, sm, vh.cambio);
      try { const prods = await getProductos(); setAllProducts(Array.isArray(prods) ? prods : []); } catch {}
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 1200);
      setCart([]); setMetodo(null); setRecibido(''); setSelectedClient(null); setQuery(''); setCambio(0);
      setShowMobileCart(false);
      searchRef.current?.focus();
    } catch (err) { toast.error(err?.response?.data?.message ?? 'Error al registrar venta'); }
    finally { setSubmitting(false); }
  }

  const canCheckout = cart.length > 0 && metodo && !submitting;

  /* ─── RENDER ─── */
  return (
    <div style={S.page}>
      {/* LEFT: Products */}
      <div style={S.left}>
        {/* Search bar */}
        <div style={S.searchRow}>
          <div style={S.searchWrap}>
            <FiSearch style={S.sIcon} />
            <input ref={searchRef} type="text" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={handleSearchKeyDown} placeholder="Buscar producto o escanear codigo..." style={S.sInput} autoComplete="off" />
            {query && <button onClick={() => setQuery('')} style={S.clearBtn}><FiX size={18} /></button>}
          </div>
          <button onClick={startCameraScanner} style={S.camBtn} title="Escanear con camara"><FiCamera size={22} /></button>
          <button onClick={() => setShowMobileCart(true)} style={S.mobCartBtn} className="mob-only">
            <FiShoppingCart size={22} />
            {itemCount > 0 && <span style={S.mobBadge}>{itemCount}</span>}
          </button>
        </div>

        {/* Category bar */}
        <div style={S.catBar}>
          <button style={{ ...S.catBtn, ...(selectedCat === null ? S.catAct : {}) }} onClick={() => setSelectedCat(null)}>
            🏪 Todos
          </button>
          {categorias.map(c => (
            <button key={c.id} style={{ ...S.catBtn, ...(selectedCat === c.id ? S.catAct : {}) }} onClick={() => setSelectedCat(selectedCat === c.id ? null : c.id)}>
              {getEmoji(c.nombre)} {c.nombre}
            </button>
          ))}
        </div>

        {/* Product grid with pagination */}
        {(() => {
          const totalPages = Math.ceil(filteredProducts.length / ITEMS_PER_PAGE);
          const start = currentPage * ITEMS_PER_PAGE;
          const pageProducts = filteredProducts.slice(start, start + ITEMS_PER_PAGE);
          return (
            <>
              <div style={S.grid}>
                {loading && <div style={S.empty}>Cargando productos...</div>}
                {!loading && filteredProducts.length === 0 && (
                  <div style={S.empty}>
                    {query.trim() ? 'No se encontraron productos' : selectedCat ? 'No hay productos en esta categoria' : 'No hay productos registrados'}
                  </div>
                )}
                {pageProducts.map(p => {
                  const cn = p.categoria?.nombre || '';
                  const em = getEmoji(cn);
                  const co = getColor(cn);
                  const ic = cart.find(i => i.producto.id === p.id);
                  const low = p.stock <= (p.stockMinimo || 0);
                  return (
                    <div key={p.id} style={{ ...S.card, ...(ic ? { borderColor: '#1B7A5A', boxShadow: '0 0 0 2px rgba(27,122,90,0.2)' } : {}), ...(p.stock <= 0 ? { opacity: 0.5 } : {}) }} onClick={() => addToCart(p)} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') addToCart(p); }}>
                      <div style={{ ...S.catTag, background: co + '20', color: co }}>{cn || 'Sin cat.'}</div>
                      {p.imagenUrl ? (
                        <div style={S.imgWrap}><img src={p.imagenUrl} alt={p.nombre} style={S.pImg} /></div>
                      ) : (
                        <div style={S.emoji}>{em}</div>
                      )}
                      <div style={S.pName}>{p.nombre}</div>
                      <div style={S.pPrice}>{formatMoney(p.precioVenta ?? p.precio)}</div>
                      <div style={{ ...S.pStock, color: low ? '#E07A3A' : '#999' }}>{p.stock <= 0 ? 'AGOTADO' : 'Stock: ' + p.stock}</div>
                      {ic && <div style={S.inCart}>{ic.cantidad} en carrito</div>}
                    </div>
                  );
                })}
              </div>
              {totalPages > 1 && (
                <div style={S.pagination}>
                  <button style={{ ...S.pageBtn, ...(currentPage === 0 ? { opacity: 0.3, cursor: 'default' } : {}) }} onClick={() => currentPage > 0 && setCurrentPage(currentPage - 1)} disabled={currentPage === 0}>
                    <FiChevronLeft size={18} />
                  </button>
                  <span style={S.pageInfo}>{currentPage + 1} / {totalPages}</span>
                  <button style={{ ...S.pageBtn, ...(currentPage >= totalPages - 1 ? { opacity: 0.3, cursor: 'default' } : {}) }} onClick={() => currentPage < totalPages - 1 && setCurrentPage(currentPage + 1)} disabled={currentPage >= totalPages - 1}>
                    <FiChevronRight size={18} />
                  </button>
                </div>
              )}
            </>
          );
        })()}
      </div>

      {/* RIGHT: Cart (desktop) */}
      <div style={S.right} className="desk-cart">
        <CartPanel cart={cart} itemCount={itemCount} total={total} metodo={metodo} recibido={recibido} cambio={cambio} canCheckout={canCheckout} submitting={submitting} selectedClient={selectedClient} historial={historial} showHistorial={showHistorial} fmt={formatMoney} updateQty={updateQty} removeFromCart={removeFromCart} handleMetodo={handleMetodo} setRecibido={setRecibido} setCambio={setCambio} handleCobrar={handleCobrar} setShowHistorial={setShowHistorial} imprimirTicket={imprimirTicket} />
      </div>

      {/* Mobile cart overlay */}
      {showMobileCart && (
        <div style={S.mobOver} className="mob-only">
          <div style={S.mobPanel}>
            <button onClick={() => setShowMobileCart(false)} style={S.mobClose}><FiX size={24} /> Cerrar</button>
            <CartPanel cart={cart} itemCount={itemCount} total={total} metodo={metodo} recibido={recibido} cambio={cambio} canCheckout={canCheckout} submitting={submitting} selectedClient={selectedClient} historial={historial} showHistorial={showHistorial} fmt={formatMoney} updateQty={updateQty} removeFromCart={removeFromCart} handleMetodo={handleMetodo} setRecibido={setRecibido} setCambio={setCambio} handleCobrar={handleCobrar} setShowHistorial={setShowHistorial} imprimirTicket={imprimirTicket} />
          </div>
        </div>
      )}

      {/* Camera scanner overlay */}
      {showScanner && (
        <div style={S.scanOver}>
          <p style={{ color: '#fff', fontSize: 18, fontWeight: 700, marginBottom: 16 }}>📷 Apunta al codigo de barras</p>
          <div style={{ position: 'relative', width: 320, height: 240, borderRadius: 16, overflow: 'hidden', border: '3px solid #1B7A5A' }}>
            <video ref={videoRef} style={{ width: '100%', height: '100%', objectFit: 'cover' }} playsInline muted />
            <div style={{ position: 'absolute', top: '50%', left: '10%', right: '10%', height: 2, background: '#E07A3A', animation: 'scanline 1.5s ease-in-out infinite alternate' }} />
          </div>
          <button onClick={stopCameraScanner} style={{ marginTop: 20, padding: '12px 32px', background: '#E07A3A', color: '#fff', border: 'none', borderRadius: 12, fontSize: 16, fontWeight: 700, cursor: 'pointer' }}>Cancelar</button>
        </div>
      )}

      {/* Historial modal */}
      {showHistorial && (
        <div style={S.modOver} onClick={() => setShowHistorial(false)}>
          <div style={S.histModal} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: 20, color: '#2C1810' }}><FiClock style={{ marginRight: 8, verticalAlign: 'middle' }} /> Ventas Recientes</h2>
              <button onClick={() => setShowHistorial(false)} style={{ background: 'none', border: 'none', fontSize: 24, cursor: 'pointer', color: '#999' }}>×</button>
            </div>
            {historial.length === 0 ? (
              <p style={{ textAlign: 'center', color: '#999', padding: 20 }}>No hay ventas</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {historial.map(v => (
                  <div key={v.id} style={{ border: '1px solid #E8E0D8', borderRadius: 12, padding: '12px 16px', background: '#FDFBF9' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <div><span style={{ fontSize: 14, color: '#666' }}>{v.fecha}</span><span style={{ fontSize: 14, color: '#999', marginLeft: 8 }}>{v.hora}</span></div>
                      <span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 6, fontWeight: 600, background: v.metodo === 'EFECTIVO' ? '#E8F5E9' : v.metodo === 'TARJETA' ? '#E3F2FD' : '#FFF3E0', color: v.metodo === 'EFECTIVO' ? '#1B7A5A' : v.metodo === 'TARJETA' ? '#1565C0' : '#E07A3A' }}>
                        {v.metodo === 'EFECTIVO' ? 'Efectivo' : v.metodo === 'TARJETA' ? 'Tarjeta' : 'Fiado'}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, color: '#555', marginBottom: 8 }}>{v.items.map(i => i.producto.nombre).join(', ')}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 20, fontWeight: 800, color: '#1B7A5A' }}>{formatMoney(v.total)}</span>
                      <button onClick={() => imprimirTicket(v.items, v.total, v.metodo, v.cambio)} style={{ background: '#1B7A5A', color: '#fff', border: 'none', borderRadius: 8, padding: '6px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <FiPrinter size={14} /> Reimprimir
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Client modal */}
      {showClientModal && (
        <div style={S.modOver} onClick={() => setShowClientModal(false)}>
          <div style={S.cliModal} onClick={e => e.stopPropagation()}>
            <div style={{ padding: '20px 24px', borderBottom: '2px solid #E8E0D8', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 20, fontWeight: 700 }}>
              <span>Seleccionar Cliente</span>
              <button style={{ padding: '10px 18px', border: 'none', background: '#FFF8F0', borderRadius: 8, fontSize: 16, fontWeight: 600, cursor: 'pointer' }} onClick={() => setShowClientModal(false)}>Cerrar</button>
            </div>
            <div style={{ padding: '14px 24px', borderBottom: '1px solid #E8E0D8' }}>
              <input type="text" value={clientSearch} onChange={e => { setClientSearch(e.target.value); loadClients(e.target.value); }} placeholder="Buscar por nombre..." style={{ width: '100%', padding: '14px 16px', fontSize: 18, border: '2px solid #E8E0D8', borderRadius: 8, outline: 'none', fontFamily: 'inherit' }} autoFocus />
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
              {loadingClients && <div style={{ padding: 24, textAlign: 'center', color: '#999' }}>Buscando...</div>}
              {!loadingClients && clients.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: '#999' }}>No se encontraron clientes</div>}
              {clients.map(c => (
                <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 24px', cursor: 'pointer', borderBottom: '1px solid #E8E0D8', fontSize: 18, fontWeight: 500 }} onClick={() => selectClient(c)}
                  onMouseEnter={e => { e.currentTarget.style.background = '#FFF8F0'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                  <div style={{ width: 40, height: 40, borderRadius: '50%', background: '#FFF8F0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, color: '#999' }}><FiUser /></div>
                  <span>{c.nombre}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Success animation */}
      {showSuccess && (
        <div style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(27,122,90,0.15)', zIndex: 2000, pointerEvents: 'none', animation: 'posFade 1.2s ease-in-out' }}>
          <div style={{ fontSize: 80, animation: 'posPop 0.4s ease-out' }}>&#10003;</div>
        </div>
      )}

      <style>{`
        *, *::before, *::after { box-sizing: border-box; }
        @keyframes scanline { from { top: 30%; } to { top: 70%; } }
        @keyframes posFade { 0% { opacity: 0; } 20% { opacity: 1; } 80% { opacity: 1; } 100% { opacity: 0; } }
        @keyframes posPop { 0% { transform: scale(0.3); opacity: 0; } 60% { transform: scale(1.2); opacity: 1; } 100% { transform: scale(1); } }
        .mob-only { display: none !important; }
        @media (max-width: 900px) {
          .desk-cart { display: none !important; }
          .mob-only { display: flex !important; }
        }
        div::-webkit-scrollbar { width: 6px; }
        div::-webkit-scrollbar-thumb { background: #ddd; border-radius: 3px; }
      `}</style>
    </div>
  );
}

/* ─── Cart Panel sub-component ─── */
function CartPanel({ cart, itemCount, total, metodo, recibido, cambio, canCheckout, submitting, selectedClient, historial, showHistorial, fmt, updateQty, removeFromCart, handleMetodo, setRecibido, setCambio, handleCobrar, setShowHistorial, imprimirTicket }) {
  return (
    <>
      <div style={S.cartHdr}>
        <div style={S.cartTtl}>
          <FiShoppingCart size={22} />
          <span>Carrito</span>
          {itemCount > 0 && <span style={S.cartBdg}>{itemCount}</span>}
        </div>
        {historial.length > 0 && (
          <button onClick={() => setShowHistorial(!showHistorial)} style={S.histBtn}>
            <FiClock size={14} /> {historial.length}
          </button>
        )}
      </div>

      {cart.length === 0 ? (
        <div style={S.cartMt}>
          <FiShoppingCart style={{ fontSize: 48, opacity: 0.2 }} />
          <div style={{ fontSize: 16, fontWeight: 500 }}>Carrito vacio</div>
          <div style={{ fontSize: 13 }}>Toca un producto para agregarlo</div>
        </div>
      ) : (
        <div style={S.cartLst}>
          {cart.map(i => (
            <div key={i.producto.id} style={S.cartIt}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={S.cartNm}>{i.producto.nombre}</div>
                <div style={{ fontSize: 13, color: '#999' }}>{fmt(i.precioUnitario)} c/u</div>
              </div>
              <div style={S.qCtrl}>
                <button style={S.qBtn} onClick={() => updateQty(i.producto.id, -1)}><FiMinus size={16} /></button>
                <span style={S.qVal}>{i.cantidad}</span>
                <button style={S.qBtn} onClick={() => updateQty(i.producto.id, 1)}><FiPlus size={16} /></button>
              </div>
              <div style={S.cartSub}>{fmt(i.cantidad * i.precioUnitario)}</div>
              <button style={S.delBtn} onClick={() => removeFromCart(i.producto.id)}><FiTrash2 size={16} /></button>
            </div>
          ))}
        </div>
      )}

      <div style={S.cartFt}>
        <div style={S.totRow}>
          <span style={{ fontSize: 18, fontWeight: 600, color: '#999' }}>TOTAL</span>
          <span style={{ fontSize: 32, fontWeight: 800, fontFamily: "'Nunito', sans-serif" }}>{fmt(total)}</span>
        </div>
        <div style={S.payRow}>
          {[
            { k: 'EFECTIVO', l: '💵 Efectivo', bg: '#1B7A5A' },
            { k: 'TARJETA', l: '💳 Tarjeta', bg: '#3B82F6' },
            { k: 'FIADO', l: '👤 Fiado', bg: '#E07A3A' },
          ].map(m => {
            const sel = metodo === m.k;
            const has = metodo !== null;
            return (
              <button key={m.k} onClick={() => handleMetodo(m.k)} style={{ ...S.payBtn, background: m.bg, ...(sel ? { transform: 'scale(0.95)', boxShadow: '0 0 0 3px ' + m.bg + '40' } : has ? { opacity: 0.4 } : {}) }}>
                {m.l}
                {m.k === 'FIADO' && selectedClient && <span style={{ fontSize: 11, display: 'block' }}>{selectedClient.nombre}</span>}
              </button>
            );
          })}
        </div>

        {metodo === 'EFECTIVO' && cart.length > 0 && (
          <div style={{ background: '#F5F0EB', borderRadius: 10, padding: '10px 14px', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span style={{ fontSize: 14, fontWeight: 600, color: '#2C1810' }}>💵 Pago con:</span>
              <div style={{ position: 'relative', flex: 1 }}>
                <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 16, fontWeight: 600, color: '#1B7A5A' }}>$</span>
                <input type="number" value={recibido} onChange={e => { setRecibido(e.target.value); const r = parseFloat(e.target.value); setCambio(r > total ? r - total : 0); }} placeholder="0.00" style={{ width: '100%', padding: '8px 10px 8px 28px', border: '2px solid #1B7A5A', borderRadius: 8, fontSize: 18, fontWeight: 700, outline: 'none', background: '#fff', color: '#2C1810' }} autoComplete="off" />
              </div>
            </div>
            {recibido && parseFloat(recibido) > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderRadius: 8, background: parseFloat(recibido) >= total ? '#E8F5E9' : '#FFF3E0', marginTop: 4 }}>
                <span style={{ fontSize: 15, fontWeight: 600, color: parseFloat(recibido) >= total ? '#1B7A5A' : '#E07A3A' }}>
                  {parseFloat(recibido) >= total ? '🔄 Cambio:' : '⚠️ Falta:'}
                </span>
                <span style={{ fontSize: 22, fontWeight: 800, color: parseFloat(recibido) >= total ? '#1B7A5A' : '#E07A3A' }}>
                  {fmt(Math.abs(parseFloat(recibido) - total))}
                </span>
              </div>
            )}
          </div>
        )}

        <button style={{ ...S.cobBtn, ...(canCheckout ? {} : { opacity: 0.4, cursor: 'not-allowed' }) }} disabled={!canCheckout} onClick={handleCobrar}>
          {submitting ? 'Procesando...' : 'COBRAR ' + fmt(total)}
        </button>
      </div>
    </>
  );
}

/* ─── Styles ─── */
const S = {
  page: { display: 'flex', height: '100vh', overflow: 'hidden', background: '#FFF8F0', boxSizing: 'border-box' },
  left: { flex: 1, display: 'flex', flexDirection: 'column', padding: 16, overflow: 'hidden', minWidth: 0, boxSizing: 'border-box', paddingRight: 330 },
  searchRow: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexShrink: 0 },
  searchWrap: { position: 'relative', flex: 1 },
  sIcon: { position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#999', fontSize: 20, pointerEvents: 'none' },
  sInput: { width: '100%', padding: '14px 40px 14px 44px', fontSize: 17, fontFamily: 'inherit', border: '2px solid #E8E0D8', borderRadius: 12, outline: 'none', background: '#fff', color: '#2C1810', boxSizing: 'border-box' },
  clearBtn: { position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#999', cursor: 'pointer', padding: 4 },
  camBtn: { width: 48, height: 48, borderRadius: 12, border: '2px solid #E8E0D8', background: '#fff', color: '#1B7A5A', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  mobCartBtn: { position: 'relative', width: 48, height: 48, borderRadius: 12, border: 'none', background: '#1B7A5A', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  mobBadge: { position: 'absolute', top: -4, right: -4, background: '#E07A3A', color: '#fff', borderRadius: 10, padding: '1px 6px', fontSize: 11, fontWeight: 700 },
  catBar: { display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 12, flexShrink: 0, scrollbarWidth: 'none' },
  catBtn: { padding: '10px 18px', borderRadius: 24, border: '2px solid #E8E0D8', background: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap', color: '#2C1810', transition: 'all .15s', flexShrink: 0 },
  catAct: { background: '#1B7A5A', color: '#fff', borderColor: '#1B7A5A' },
  grid: { flex: 1, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10, alignContent: 'start', padding: '0 4px 8px' },
  pagination: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, padding: '8px 0', flexShrink: 0 },
  pageBtn: { width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #E8E0D8', background: '#fff', borderRadius: 10, cursor: 'pointer', color: '#1B7A5A', fontWeight: 700, transition: 'all .15s' },
  pageInfo: { fontSize: 15, fontWeight: 700, color: '#2C1810' },
  card: { background: '#fff', borderRadius: 14, padding: 12, cursor: 'pointer', userSelect: 'none', display: 'flex', flexDirection: 'column', gap: 4, border: '2px solid transparent', transition: 'all .15s', boxShadow: '0 1px 3px rgba(0,0,0,0.06)', position: 'relative', minHeight: 120 },
  catTag: { fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 4, alignSelf: 'flex-start' },
  emoji: { fontSize: 28, textAlign: 'center', margin: '2px 0' },
  imgWrap: { width: '100%', height: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '2px 0', overflow: 'hidden', borderRadius: 8 },
  pImg: { width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8 },
  pName: { fontSize: 12, fontWeight: 700, color: '#2C1810', lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', textTransform: 'uppercase' },
  pPrice: { fontSize: 16, fontWeight: 800, color: '#1B7A5A' },
  pStock: { fontSize: 10, fontWeight: 500 },
  inCart: { position: 'absolute', top: 8, right: 8, background: '#1B7A5A', color: '#fff', borderRadius: 8, padding: '2px 8px', fontSize: 11, fontWeight: 700 },
  empty: { gridColumn: '1 / -1', textAlign: 'center', padding: '60px 20px', color: '#999', fontSize: 16 },
  right: { position: 'fixed', top: 0, right: 0, width: 320, height: '100vh', display: 'flex', flexDirection: 'column', borderLeft: '2px solid #E8E0D8', background: '#fff', overflow: 'hidden', boxSizing: 'border-box', zIndex: 50 },
  cartHdr: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '2px solid #F0E6D8', flexShrink: 0 },
  cartTtl: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 20, fontWeight: 700, fontFamily: "'Nunito', sans-serif", color: '#2C1810' },
  cartBdg: { background: '#E07A3A', color: '#fff', borderRadius: 20, padding: '2px 10px', fontSize: 14, fontWeight: 700 },
  histBtn: { background: 'transparent', color: '#1B7A5A', border: '2px solid #1B7A5A', borderRadius: 8, padding: '4px 10px', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 },
  cartMt: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#999', gap: 8, padding: 30 },
  cartLst: { flex: 1, overflowY: 'auto', padding: '4px 0' },
  cartIt: { display: 'flex', alignItems: 'center', padding: '10px 16px', gap: 8, borderBottom: '1px solid #F0E6D8' },
  cartNm: { fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: '#2C1810' },
  qCtrl: { display: 'flex', alignItems: 'center', gap: 0, flexShrink: 0 },
  qBtn: { width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #E8E0D8', background: '#FFF8F0', borderRadius: 8, cursor: 'pointer', color: '#2C1810', fontWeight: 700 },
  qVal: { width: 32, textAlign: 'center', fontSize: 16, fontWeight: 700 },
  cartSub: { fontSize: 15, fontWeight: 700, minWidth: 65, textAlign: 'right', flexShrink: 0, color: '#2C1810' },
  delBtn: { width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', background: 'none', color: '#E07A3A', cursor: 'pointer', borderRadius: 8, flexShrink: 0 },
  cartFt: { flexShrink: 0, borderTop: '2px solid #F0E6D8', padding: '14px 16px 18px', background: '#fff' },
  totRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 },
  payRow: { display: 'flex', gap: 8, marginBottom: 10 },
  payBtn: { flex: 1, padding: '12px 6px', border: 'none', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer', color: '#fff', minHeight: 46, transition: 'all .15s' },
  cobBtn: { width: '100%', padding: 16, border: 'none', borderRadius: 12, background: '#1B7A5A', color: '#fff', fontSize: 20, fontWeight: 800, fontFamily: "'Nunito', sans-serif", cursor: 'pointer', minHeight: 56, letterSpacing: 0.5, transition: 'all .15s' },
  scanOver: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 9999, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' },
  modOver: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 },
  histModal: { background: '#fff', borderRadius: 16, width: '90%', maxWidth: 500, maxHeight: '80vh', overflow: 'auto', padding: 24, boxShadow: '0 20px 60px rgba(0,0,0,0.3)' },
  cliModal: { background: '#fff', borderRadius: 12, width: '90%', maxWidth: 440, maxHeight: '80vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' },
  mobOver: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 500, display: 'flex', justifyContent: 'flex-end' },
  mobPanel: { width: '85%', maxWidth: 400, height: '100%', background: '#fff', display: 'flex', flexDirection: 'column', boxShadow: '-4px 0 20px rgba(0,0,0,0.2)' },
  mobClose: { display: 'flex', alignItems: 'center', gap: 8, padding: '14px 16px', background: '#FFF8F0', border: 'none', borderBottom: '2px solid #E8E0D8', fontSize: 16, fontWeight: 600, cursor: 'pointer', color: '#2C1810' },
};
