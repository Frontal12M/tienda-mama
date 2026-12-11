import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { getProductos, getProductosBajoStock, getVentasHoy, getResumenVentas, getVentasRango } from '../services/api';

function hoyStr() {
  return new Date().toISOString().split('T')[0];
}

function fechaBonita() {
  return new Date().toLocaleDateString('es-MX', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
}

function diasSemana() {
  const dias = [];
  const hoy = new Date();
  const dow = hoy.getDay(); // 0=dom
  const lunes = new Date(hoy);
  lunes.setDate(hoy.getDate() - ((dow + 6) % 7));
  const nombres = ['Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab', 'Dom'];
  for (let i = 0; i < 7; i++) {
    const d = new Date(lunes);
    d.setDate(lunes.getDate() + i);
    dias.push({ nombre: nombres[i], fecha: d.toISOString().split('T')[0], esHoy: d.toDateString() === hoy.toDateString() });
  }
  return dias;
}

const fmt = (n) => Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function Dashboard() {
  const navigate = useNavigate();
  const [ventas, setVentas] = useState([]);
  const [resumen, setResumen] = useState(null);
  const [bajoStock, setBajoStock] = useState([]);
  const [ventasSemana, setVentasSemana] = useState({});
  const [cargando, setCargando] = useState(true);
  const [productos, setProductos] = useState([]);
  const barcodeBuffer = useRef('');

  // Barcode scanner from dashboard
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Enter' && barcodeBuffer.current.length >= 4) {
        e.preventDefault();
        const code = barcodeBuffer.current;
        barcodeBuffer.current = '';
        navigate('/ventas', { state: { scanCode: code } });
        return;
      }
      if (/^\d$/.test(e.key)) {
        barcodeBuffer.current += e.key;
      } else if (e.key !== 'Enter' && e.key.length === 1) {
        barcodeBuffer.current = '';
      }
      clearTimeout(window._barcodeTimeout);
      window._barcodeTimeout = setTimeout(() => { barcodeBuffer.current = ''; }, 2000);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate]);

  useEffect(() => {
    async function cargar() {
      setCargando(true);
      try {
        const hoy = hoyStr();
        const [ventasData, bajoStockData, productosData] = await Promise.all([
          getVentasHoy(),
          getProductosBajoStock(),
          getProductos(),
        ]);
        setVentas(ventasData || []);
        setBajoStock(bajoStockData || []);
        setProductos(productosData || []);
        try {
          const resumenData = await getResumenVentas(hoy, hoy);
          setResumen(resumenData);
        } catch { setResumen(null); }

        // Load weekly sales
        const dias = diasSemana();
        const semanaData = {};
        for (const d of dias) {
          try {
            const r = await getResumenVentas(d.fecha, d.fecha);
            semanaData[d.fecha] = r?.totalVentas || 0;
          } catch { semanaData[d.fecha] = 0; }
        }
        setVentasSemana(semanaData);
      } catch (err) {
        console.error('Error cargando dashboard:', err);
      } finally { setCargando(false); }
    }
    cargar();
  }, []);

  const totalVendido = resumen?.totalVentas ?? ventas.reduce((s, v) => s + Number(v.total || 0), 0);
  const cantidadVentas = resumen?.cantidadVentas ?? ventas.length;

  let ganancia = 0, gananciaDisponible = false;
  ventas.forEach((v) => {
    (v.detalles || []).forEach((d) => {
      const pv = d.producto?.precioVenta ?? d.precioUnitario ?? 0;
      const pc = d.producto?.precioCompra ?? 0;
      if (pc > 0) { ganancia += d.cantidad * (pv - pc); gananciaDisponible = true; }
    });
  });

  const porMetodo = {};
  ventas.forEach((v) => {
    const m = v.metodoPago || 'EFECTIVO';
    if (!porMetodo[m]) porMetodo[m] = { count: 0, total: 0 };
    porMetodo[m].count += 1;
    porMetodo[m].total += Number(v.total || 0);
  });

  // Top products
  // Inventory investment calculations
  const inversion = productos.reduce((sum, p) => sum + (Number(p.precioCompra || 0) * Number(p.stock || 0)), 0);
  const valorInventario = productos.reduce((sum, p) => sum + (Number(p.precioVenta || 0) * Number(p.stock || 0)), 0);
  const gananciaPotencial = valorInventario - inversion;
  const totalProductos = productos.length;
  const totalUnidades = productos.reduce((sum, p) => sum + Number(p.stock || 0), 0);

  const productCount = {};
  ventas.forEach(v => {
    (v.detalles || []).forEach(d => {
      const name = d.producto?.nombre || 'Producto';
      const cat = d.producto?.categoria?.nombre || '';
      if (!productCount[name]) productCount[name] = { nombre: name, cantidad: 0, total: 0, categoria: cat };
      productCount[name].cantidad += d.cantidad;
      productCount[name].total += d.cantidad * (d.precioUnitario || 0);
    });
  });
  const topProducts = Object.values(productCount).sort((a, b) => b.cantidad - a.cantidad).slice(0, 4);
  const catEmoji = { Bebidas: '🥤', Botanas: '🍿', Lacteos: '🥛', Abarrotes: '🛒', Limpieza: '🧹', 'Higiene Personal': '🧴', Panaderia: '🍞', 'Frutas y Verduras': '🥬' };

  // Weekly chart data
  const dias = diasSemana();
  const maxVenta = Math.max(...dias.map(d => ventasSemana[d.fecha] || 0), 1);

  if (cargando) {
    return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '80vh', color: '#8B7355' }}>Cargando...</div>;
  }

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '32px 24px', fontFamily: "'Inter', sans-serif" }}>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div style={{ fontFamily: "'Nunito', sans-serif", fontSize: 32, fontWeight: 800, color: '#2C1810' }}>🌸 ¡Buen día, Doña Lirios!</div>
          <div style={{ fontSize: 15, color: '#8B7355', marginTop: 4, textTransform: 'capitalize' }}>{fechaBonita()}</div>
        </div>
        <button onClick={() => navigate('/ventas')} style={{ background: '#1B7A5A', color: 'white', border: 'none', borderRadius: 16, padding: '16px 32px', fontSize: 18, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, boxShadow: '0 4px 12px rgba(27,122,90,0.3)' }}>
          🛒 Nueva Venta
        </button>
      </div>

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 32 }}>
        {[
          { emoji: '💰', label: 'Ventas Hoy', value: '$' + fmt(totalVendido), sub: cantidadVentas + ' tickets', color: '#1B7A5A', bg: '#E8F5E9' },
          { emoji: '📈', label: 'Ganancia', value: gananciaDisponible ? '$' + fmt(ganancia) : '—', sub: gananciaDisponible ? Math.round((ganancia / (totalVendido || 1)) * 100) + '% margen' : '', color: '#E07A3A', bg: '#FFF3E0' },
          { emoji: '🧾', label: 'Ventas', value: String(cantidadVentas), sub: 'tickets hoy', color: '#2C1810', bg: '#E3F2FD' },
          { emoji: '🏦', label: 'En Caja', value: '$' + fmt(porMetodo.EFECTIVO?.total || 0), sub: 'efectivo disponible', color: '#2C1810', bg: '#F3E5F5' },
        ].map((c, i) => (
          <div key={i} style={{ background: 'white', borderRadius: 16, padding: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <div style={{ width: 44, height: 44, borderRadius: 12, background: c.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>{c.emoji}</div>
              <div style={{ fontSize: 13, color: '#8B7355', fontWeight: 600 }}>{c.label}</div>
            </div>
            <div style={{ fontSize: 32, fontWeight: 800, color: c.color, fontFamily: "'Nunito', sans-serif" }}>{c.value}</div>
            <div style={{ fontSize: 12, color: '#8B7355', marginTop: 4 }}>{c.sub}</div>
          </div>
        ))}
      </div>

      {/* Chart + Top Products */}
      <div style={{ display: 'grid', gridTemplateColumns: '3fr 2fr', gap: 20, marginBottom: 32 }}>

        {/* Weekly Chart */}
        <div style={{ background: 'white', borderRadius: 16, padding: 24, boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#2C1810', marginBottom: 20 }}>📊 Ventas de la Semana</div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, height: 160, padding: '0 8px' }}>
            {dias.map((d) => {
              const val = ventasSemana[d.fecha] || 0;
              const h = val > 0 ? Math.max(20, (val / maxVenta) * 140) : 20;
              return (
                <div key={d.fecha} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <div style={{
                    width: '100%', borderRadius: '8px 8px 0 0', height: h,
                    background: d.esHoy ? '#1B7A5A' : val > 0 ? '#E8F5E9' : '#F5F5F5',
                    border: val === 0 ? '1px dashed #DDD' : 'none',
                  }} />
                  <div style={{ fontSize: 11, fontWeight: d.esHoy ? 700 : 600, color: d.esHoy ? '#1B7A5A' : '#8B7355' }}>{d.nombre}</div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: d.esHoy ? '#1B7A5A' : val > 0 ? '#2C1810' : '#CCC' }}>
                    {val > 0 ? '$' + (val >= 1000 ? (val / 1000).toFixed(1) + 'k' : val.toFixed(0)) : '—'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Top Products */}
        <div style={{ background: 'white', borderRadius: 16, padding: 24, boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#2C1810', marginBottom: 16 }}>🏆 Más Vendidos Hoy</div>
          {topProducts.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: '#8B7355', fontSize: 14 }}>Sin ventas aún</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {topProducts.map((p, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 10, background: '#FAFAF5', borderRadius: 12 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: '#E8F5E9', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>
                    {catEmoji[p.categoria] || '📦'}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: '#2C1810' }}>{p.nombre}</div>
                    <div style={{ fontSize: 12, color: '#8B7355' }}>{p.cantidad} vendidos</div>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#1B7A5A' }}>${fmt(p.total)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Inventory Investment */}
      <div style={{ background: "white", borderRadius: 16, padding: 24, boxShadow: "0 1px 3px rgba(0,0,0,0.06)", marginBottom: 32 }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: "#2C1810", marginBottom: 16 }}>📦 Inversión en Inventario</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 16 }}>
          <div style={{ padding: 16, background: "#FFF3E0", borderRadius: 12, textAlign: "center" }}>
            <div style={{ fontSize: 13, color: "#8B7355", fontWeight: 600, marginBottom: 4 }}>Invertido (costo)</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: "#E07A3A", fontFamily: "Nunito, sans-serif" }}>{"$" + fmt(inversion)}</div>
          </div>
          <div style={{ padding: 16, background: "#E8F5E9", borderRadius: 12, textAlign: "center" }}>
            <div style={{ fontSize: 13, color: "#8B7355", fontWeight: 600, marginBottom: 4 }}>Valor inventario (venta)</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: "#1B7A5A", fontFamily: "Nunito, sans-serif" }}>{"$" + fmt(valorInventario)}</div>
          </div>
          <div style={{ padding: 16, background: "#E3F2FD", borderRadius: 12, textAlign: "center" }}>
            <div style={{ fontSize: 13, color: "#8B7355", fontWeight: 600, marginBottom: 4 }}>Ganancia potencial</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: "#1565C0", fontFamily: "Nunito, sans-serif" }}>{"$" + fmt(gananciaPotencial)}</div>
          </div>
          <div style={{ padding: 16, background: "#F3E5F5", borderRadius: 12, textAlign: "center" }}>
            <div style={{ fontSize: 13, color: "#8B7355", fontWeight: 600, marginBottom: 4 }}>Productos / Unidades</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: "#7B1FA2", fontFamily: "Nunito, sans-serif" }}>{totalProductos + " / " + totalUnidades}</div>
          </div>
        </div>
        {inversion === 0 && <div style={{ marginTop: 12, padding: 12, background: "#FFF8E1", borderRadius: 8, fontSize: 13, color: "#F57F17", textAlign: "center" }}>💡 Agrega el precio de compra a tus productos para ver la inversión real</div>}
      </div>

      {/* Bottom: Stock Alerts + Payment Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>

        {/* Stock Alerts */}
        <div style={{ background: 'white', borderRadius: 16, padding: 24, boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#2C1810', marginBottom: 16 }}>⚠️ Alertas de Stock</div>
          {bajoStock.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', fontSize: 16, color: '#1B7A5A', background: 'rgba(27,122,90,0.06)', borderRadius: 12, fontWeight: 600 }}>✅ Todo bien con el stock</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {bajoStock.slice(0, 4).map(p => (
                <div key={p.id} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '12px 16px', borderRadius: 12,
                  background: p.stock === 0 ? '#FFEBEE' : '#FFF3E0',
                  borderLeft: `4px solid ${p.stock === 0 ? '#E53935' : '#E07A3A'}`,
                }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: '#2C1810' }}>{p.nombre}</div>
                    <div style={{ fontSize: 12, color: p.stock === 0 ? '#E53935' : '#E07A3A', fontWeight: 600 }}>
                      {p.stock === 0 ? 'AGOTADO' : `Quedan ${p.stock}`} — Mínimo: {p.stockMinimo}
                    </div>
                  </div>
                  <div style={{ background: p.stock === 0 ? '#E53935' : '#E07A3A', color: 'white', padding: '4px 10px', borderRadius: 8, fontSize: 12, fontWeight: 700 }}>
                    {p.stock === 0 ? 'Agotado' : 'Bajo'}
                  </div>
                </div>
              ))}
            </div>
          )}
          {bajoStock.length > 0 && (
            <button onClick={() => navigate('/compras')} style={{ marginTop: 16, width: '100%', padding: 12, background: '#1B7A5A', color: 'white', border: 'none', borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              📋 Ver lista de compras
            </button>
          )}
        </div>

        {/* Payment Summary */}
        <div style={{ background: 'white', borderRadius: 16, padding: 24, boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: '#2C1810', marginBottom: 16 }}>💳 Resumen del Día</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[
              { key: 'EFECTIVO', emoji: '💵', label: 'Efectivo', color: '#1B7A5A', bg: '#E8F5E9' },
              { key: 'TARJETA', emoji: '💳', label: 'Tarjeta', color: '#1565C0', bg: '#E3F2FD' },
              { key: 'FIADO', emoji: '📝', label: 'Fiado', color: '#E07A3A', bg: '#FFF3E0' },
            ].map(m => (
              <div key={m.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: m.bg, borderRadius: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 20 }}>{m.emoji}</span>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: '#2C1810' }}>{m.label}</div>
                    <div style={{ fontSize: 12, color: '#8B7355' }}>{porMetodo[m.key]?.count || 0} ventas</div>
                  </div>
                </div>
                <div style={{ fontSize: 20, fontWeight: 800, color: m.color, fontFamily: "'Nunito', sans-serif" }}>
                  ${fmt(porMetodo[m.key]?.total || 0)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
