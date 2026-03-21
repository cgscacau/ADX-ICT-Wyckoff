import streamlit as st
import pandas as pd
import numpy as np
import yfinance as yf
import datetime
import plotly.graph_objects as go
from plotly.subplots import make_subplots
import indicators_engine as ie
import time

st.set_page_config(page_title="Trading Models Dashboard", layout="wide", page_icon="📊")

st.markdown("""
<style>
    .stApp { background-color: #0e1117; }
    .metric-card {
        background: #161b22; padding: 18px; border-radius: 12px;
        border: 1px solid #30363d; text-align: center;
    }
</style>
""", unsafe_allow_html=True)

# ── SESSION STATE ──────────────────────────────────────────────────────────────
for k, v in {
    'replay_active': False, 'replay_idx': 0, 'replay_speed': 0.5,
    'opt_results_adx': None, 'opt_results_wyckoff': None, 'opt_results_ict': None,
}.items():
    if k not in st.session_state: st.session_state[k] = v

# ── DATA FETCH ─────────────────────────────────────────────────────────────────
@st.cache_data(ttl=600)
def fetch_data(ticker, days=365, interval="1d"):
    try:
        end = datetime.datetime.now()
        start = end - datetime.timedelta(days=days)
        df = yf.download(ticker, start=start, end=end, interval=interval, progress=False, auto_adjust=True)
        return df if df is not None and not df.empty else None
    except Exception:
        return None

# ── SIDEBAR ────────────────────────────────────────────────────────────────────
with st.sidebar:
    st.title("⚙️ Configurações")
    selected_asset = st.selectbox("Ativo", ["PETR4","VALE3","ITUB4","AAPL","MSFT","BTC-USD","ETH-USD"])
    custom_ticker = st.text_input("Ou digite o Ticker", placeholder="Ex: MGLU3")
    raw_ticker = custom_ticker if custom_ticker else selected_asset
    ticker = ie.normalize_ticker(raw_ticker)
    history_months = st.slider("Histórico (Meses)", 1, 60, 6)
    analysis_period = history_months * 30
    timeframe = st.selectbox("Timeframe", ["Diário (1d)", "Semanal (1wk)", "Hora (1h)"])
    interval = {"Diário (1d)": "1d", "Semanal (1wk)": "1wk", "Hora (1h)": "1h"}[timeframe]

    st.markdown("---")
    with st.expander("📊 Parâmetros ADX/DMI", expanded=True):
        di_window = st.number_input("Janela DI", 2, 100, 14, key="di_w")
        adx_window = st.number_input("Janela ADX", 2, 100, 14, key="adx_w")
        adx_threshold = st.slider("Threshold ADX", 10, 50, 32, key="adx_t")
    with st.expander("🛡️ Risco ATR (Todos os Modelos)", expanded=True):
        sl_atr = st.number_input("Stop (ATR)", 0.5, 10.0, 2.0, step=0.5, key="sl_a")
        tp_atr = st.number_input("Gain (ATR)", 0.5, 10.0, 3.0, step=0.5, key="tp_a")
    with st.expander("📦 Parâmetros Wyckoff"):
        wyckoff_lookback = st.number_input("Lookback Wyckoff", 5, 100, 20, key="w_lb")
        wyckoff_std = st.slider("Sensib. Vol. Climático", 1.0, 5.0, 2.5, step=0.1, key="w_std")
    with st.expander("🕯️ Parâmetros ICT"):
        ict_lookback = st.number_input("Lookback ICT", 2, 50, 5, key="i_lb")
        ict_tolerance = st.slider("Tolerância Liquidez (%)", 0.0, 2.0, 0.5, step=0.1, key="i_tol") / 100

# ── HEADER ─────────────────────────────────────────────────────────────────────
st.title("📊 Trading Models Dashboard")
st.markdown(f"**Ativo:** `{ticker}` | **Timeframe:** `{timeframe}` | **Período:** `{history_months} meses`")

# ── LOAD DATA ──────────────────────────────────────────────────────────────────
extra_days = 150 if interval == "1h" else 80
df_raw = fetch_data(ticker, days=analysis_period + extra_days, interval=interval)

def metric_card(title, value, subvalue="", color="#fff", border_color="#30363d", subvalue_color="#8b949e"):
    st.markdown(f"""
    <div style="background:#161b22;padding:14px;border-radius:12px;border:1px solid {border_color};text-align:center;margin-bottom:8px;">
        <div style="color:#8b949e;font-size:0.85em;">{title}</div>
        <div style="color:{color};font-size:1.5em;font-weight:bold;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">{value}</div>
        <div style="color:{subvalue_color};font-size:0.8em;margin-top:4px;">{subvalue}</div>
    </div>""", unsafe_allow_html=True)

def render_trade_markers(fig, trades, df_index, prices, row=1, col=1, is_scatter=False):
    """Adiciona marcadores de entrada (▲▼) e saída (✕) nos trades."""
    for trade in trades:
        # Entrada
        if trade['entry_time'] in df_index:
            ei = df_index.get_loc(trade['entry_time'])
            sym = "triangle-up" if trade['type'] == "LONG" else "triangle-down"
            clr = "#00ff88" if trade['type'] == "LONG" else "#ff4466"
            tag = go.Scatter(x=[ei], y=[prices.iloc[ei]], mode='markers',
                marker=dict(symbol=sym, size=16, color=clr, line=dict(color="white", width=1)),
                name=f"Entrada {trade['type']}", showlegend=False,
                hovertemplate=f"<b>ENTRADA {trade['type']}</b><br>Preço: %{{y:.2f}}<extra></extra>")
            if is_scatter: fig.add_trace(tag)
            else: fig.add_trace(tag, row=row, col=col)
        # Saída
        if trade['exit_time'] in df_index:
            xi = df_index.get_loc(trade['exit_time'])
            res_clr = "#00ff88" if trade.get('pnl', 0) > 0 else "#ff4466"
            tag2 = go.Scatter(x=[xi], y=[prices.iloc[xi]], mode='markers',
                marker=dict(symbol='x', size=14, color=res_clr, line=dict(width=2)),
                name="Saída", showlegend=False,
                hovertemplate=f"<b>SAÍDA</b> PnL: {trade.get('pnl',0):.2f}%<extra></extra>")
            if is_scatter: fig.add_trace(tag2)
            else: fig.add_trace(tag2, row=row, col=col)

if df_raw is not None and not df_raw.empty:
    df_raw = df_raw[df_raw['Close'] > 0.1].dropna().copy()
    df_raw = ie.calculate_dmi(df_raw, di_period=di_window, adx_period=adx_window)
    df_raw = df_raw.dropna(subset=['DI+', 'DI-', 'ADX'])
    df_raw = df_raw[(df_raw['DI+'] > 0) & (df_raw['DI-'] > 0) & (df_raw['ADX'] > 0)]
    df_raw = df_raw[(df_raw[['Open','High','Low','Close']] > 0.1).all(axis=1)]

if df_raw is None or df_raw.empty:
    st.error("Não foi possível carregar dados válidos. Verifique o ticker.")
    st.stop()

# ── MARKET REPLAY ──────────────────────────────────────────────────────────────
with st.expander("🎬 Market Replay (Simulador Dinâmico)", expanded=st.session_state.replay_active):
    r1, r2, r3 = st.columns([3,1,1])
    start_point = r1.slider("Ponto de Início", 0, len(df_raw)-1,
        value=st.session_state.replay_idx if st.session_state.replay_active else 0)
    st.session_state.replay_speed = r1.slider("Velocidade (seg/candle)", 0.05, 2.0, st.session_state.replay_speed)
    if r2.button("▶️ Play", use_container_width=True):
        st.session_state.replay_active = True
        if st.session_state.replay_idx == 0: st.session_state.replay_idx = start_point
        st.rerun()
    if r3.button("⏹️ Stop", use_container_width=True):
        st.session_state.replay_active = False; st.rerun()
    if st.button("🔄 Resetar", use_container_width=True):
        st.session_state.replay_active = False; st.session_state.replay_idx = 0; st.rerun()

# ── DADOS ATIVOS (REPLAY OU COMPLETO) ─────────────────────────────────────────
if st.session_state.replay_active:
    if st.session_state.replay_idx < len(df_raw):
        df = df_raw.iloc[:st.session_state.replay_idx + 1]
        st.info(f"📍 Replay Ativo | Posição: {st.session_state.replay_idx}/{len(df_raw)}")
    else:
        st.session_state.replay_active = False
        df = df_raw
else:
    df = df_raw

df_plot = df.tail(analysis_period)
date_format = '%d/%m/%y' if interval != "1h" else '%d/%m %H:%M'

# Calcula backtests e sinais UMA vez para o df ativo
bt_adx     = ie.run_system_backtest(df, di_window, adx_window, adx_threshold, sl_atr, tp_atr)
bt_wyckoff = ie.run_wyckoff_backtest(df, lookback=int(wyckoff_lookback), climatic_std=wyckoff_std, sl_atr=sl_atr, tp_atr=tp_atr)
bt_ict     = ie.run_ict_backtest(df, lookback=int(ict_lookback), tolerance=ict_tolerance, sl_atr=sl_atr, tp_atr=tp_atr)
signals    = ie.get_dmi_signals(df, adx_threshold=adx_threshold)
signals_w  = ie.get_wyckoff_signals(df, lookback=int(wyckoff_lookback), climatic_std=wyckoff_std)
signals_i  = ie.get_ict_signals(df, lookback=int(ict_lookback), tolerance=ict_tolerance)

# ── TABS INDIVIDUALIZADAS ──────────────────────────────────────────────────────
tab_adx, tab_wyckoff, tab_ict = st.tabs(["📊 ADX / DMI", "📦 Wyckoff", "🕯️ ICT / Smart Money"])

# ══════════════════════════════════════════════════════════════════════════════
# TAB 1 — ADX / DMI
# ══════════════════════════════════════════════════════════════════════════════
with tab_adx:
    st.subheader("📊 ADX / DMI — Análise de Tendência e Força")

    # Métricas
    m0, m1, m2, m3, m4 = st.columns(5)
    src = df_plot
    if len(src) >= 2:
        cp, pp = float(src['Close'].iloc[-1]), float(src['Close'].iloc[-2])
        var = (cp/pp - 1)*100
        vc, sv = ("#00cc96" if var >= 0 else "#ff4b4b"), f"{var:+.2f}%"
    else:
        cp, sv, vc = float(src['Close'].iloc[-1]) if not src.empty else 0.0, "—", "#8b949e"
    with m0: metric_card("Preço", f"R$ {cp:.2f}", sv, "#fff", "#30363d", vc)
    with m1:
        tc = "#00cc96" if signals['trend'] == "ALTA" else "#ff4b4b"
        metric_card("Tendência", signals['trend'], f"Sinal: {signals['signal']}", tc, tc)
    with m2: metric_card("ADX", f"{signals['adx']:.1f}", signals['strength'])
    with m3: metric_card("Win Rate ADX", f"{bt_adx['win_rate']:.1f}%", f"{bt_adx['trades_count']} trades")
    with m4:
        avg = bt_adx['pnl'] / bt_adx['trades_count'] if bt_adx['trades_count'] > 0 else 0
        metric_card("PnL Acum.", f"{bt_adx['pnl']:.2f}%", f"Média: {avg:.2f}%/trade")
    st.markdown("<br>", unsafe_allow_html=True)

    # Gráfico
    df_pa = df_plot.copy()
    idx_a = np.arange(len(df_pa))
    dlbl  = df_pa.index.strftime(date_format)
    fig_a = make_subplots(rows=2, cols=1, shared_xaxes=True, vertical_spacing=0.04, row_heights=[0.6, 0.4])

    # Regimes coloridos
    df_pa['regime'] = 'NEUTRO'
    df_pa.loc[(df_pa['DI+'] > df_pa['DI-']) & (df_pa['ADX'] > adx_threshold), 'regime'] = 'ALTA'
    df_pa.loc[(df_pa['DI-'] > df_pa['DI+']) & (df_pa['ADX'] > adx_threshold), 'regime'] = 'BAIXA'
    cr, si = None, 0
    for i, reg in enumerate(df_pa['regime']):
        if reg != cr:
            if cr in ['ALTA','BAIXA']:
                c = "rgba(0,204,150,0.15)" if cr == 'ALTA' else "rgba(255,75,75,0.15)"
                fig_a.add_vrect(x0=si-0.5, x1=i-0.5, fillcolor=c, layer="below", line_width=0, row=1, col=1)
            si, cr = i, reg
    if cr in ['ALTA','BAIXA']:
        c = "rgba(0,204,150,0.15)" if cr == 'ALTA' else "rgba(255,75,75,0.15)"
        fig_a.add_vrect(x0=si-0.5, x1=len(df_pa)-0.5, fillcolor=c, layer="below", line_width=0, row=1, col=1)

    fig_a.add_trace(go.Candlestick(x=idx_a, open=df_pa['Open'], high=df_pa['High'], low=df_pa['Low'], close=df_pa['Close'], name='Preço'), row=1, col=1)
    fig_a.add_trace(go.Scatter(x=idx_a, y=df_pa['DI+'], name='DI+', line=dict(color='#00cc96', width=2)), row=2, col=1)
    fig_a.add_trace(go.Scatter(x=idx_a, y=df_pa['DI-'], name='DI-', line=dict(color='#ff4b4b', width=2)), row=2, col=1)
    fig_a.add_trace(go.Scatter(x=idx_a, y=df_pa['ADX'], name='ADX', line=dict(color='white', width=2, dash='dot')), row=2, col=1)
    fig_a.add_hline(y=adx_threshold, line_dash="dash", line_color="orange", opacity=0.7, annotation_text=f"Threshold {adx_threshold}", row=2, col=1)

    kicks = ie.detect_historical_kicks(df_pa, adx_threshold=adx_threshold)
    if kicks.any():
        fig_a.add_trace(go.Scatter(x=np.where(kicks)[0], y=df_pa['ADX'].iloc[np.where(kicks)[0]],
            mode='markers', name='Kick ⚡', marker=dict(symbol='x', size=12, color='yellow')), row=2, col=1)

    if bt_adx['trades']:
        render_trade_markers(fig_a, bt_adx['trades'], df_pa.index, df_pa['Close'], row=1, col=1)

    fig_a.update_layout(height=720, template='plotly_dark', xaxis_rangeslider_visible=False,
        showlegend=True, hovermode='x unified', legend=dict(orientation='h', y=1.08))
    fig_a.update_xaxes(tickmode='array', tickvals=idx_a[::max(1,len(idx_a)//12)], ticktext=dlbl[::max(1,len(idx_a)//12)])
    st.plotly_chart(fig_a, use_container_width=True)

    # Performance + Trades
    col_s, col_t = st.columns([1,1])
    with col_s:
        tc = "#00cc96" if signals['trend'] == "ALTA" else "#ff4b4b"
        st.info(f"""
        **📢 Resumo da Situação:**
        - **Tendência:** {signals['trend']} — {signals['strength']}
        - **Sinal ADX/DMI:** {signals['signal']}
        - **DI+:** {signals.get('di_plus',0):.1f} | **DI-:** {signals.get('di_minus',0):.1f}
        - {'⚠️ Kick (Exaustão) detectado!' if signals['kick'] else '✅ Momentum estável.'}
        """)
        with st.expander("ℹ️ Teoria e Cálculo: ADX/DMI (Wilder's DMI)"):
            st.markdown("""
            ### 🏛️ Origem e Contexto
            Desenvolvido por **J. Welles Wilder Jr.** em 1978 (no clássico livro *"New Concepts in Technical Trading Systems"*), o **Index de Movimento Direcional (DMI)** é o padrão ouro para avaliar a presença, direção e força de uma tendência. Wilder buscava uma forma de filtrar ativos voláteis sem tendência definida, onde sistemas seguidores de tendência tendem a falhar.

            ### 🧮 Lógica de Cálculo (Passo a Passo)
            1.  **True Range (TR):** Calcula a maior distância percorrida pelo preço hoje (considerando o fechamento de ontem).
            2.  **Directional Movement (+DM e -DM):** Mede se o preço se moveu acima da máxima anterior ou abaixo da mínima anterior.
            3.  **Suavização de Wilder:** Aplica uma média móvel exponencial específica para estabilizar os dados (o algoritmo usa `EWMalpha=1/period`).
            4.  **DI+ e DI-:** Normaliza o movimento direcional pelo ATR (Average True Range).
            5.  **ADX (Average Directional Index):** Uma segunda suavização (DX) que nos dá a **força líquida** do movimento, independente do lado.

            ### 💡 Como Interpretar este Dashboard
            - **Cruzamento DI+/DI-:** É o gatilho de direção. Se o **Verde (DI+)** está por cima, a pressão é compradora. Se o **Vermelho (DI-)** lidera, a pressão é vendedora.
            - **Zonas de Poder do ADX:**
                - **Debaixo de 20:** Mercado em acumulação lateral ou "morto". Evite trades de tendência.
                - **Acima de 32:** Tendência robusta confirmada. É o "Sweet Spot" para o sistema operar.
                - **Pico e Queda (⚡):** O marcador de **Kick** indica que o momentum institucional está desacelerando. Pode ser hora de realizar lucros.
            """)
    with col_t:
        if bt_adx['trades']:
            with st.expander(f"📋 Trades ADX ({bt_adx['trades_count']} registros)", expanded=True):
                t_df = pd.DataFrame(bt_adx['trades'])
                t_df['entry_time'] = t_df['entry_time'].dt.strftime('%d/%m/%y %H:%M')
                t_df['exit_time']  = t_df['exit_time'].dt.strftime('%d/%m/%y %H:%M')
                st.dataframe(t_df[['type','result','pnl','entry_time','exit_time']].style.format({"pnl":"{:.2f}%"}).background_gradient(subset=['pnl'], cmap='RdYlGn'), use_container_width=True)
        else:
            st.warning("Nenhum trade gerado com os parâmetros atuais.")

    # Otimizador ADX
    with st.expander("🚀 Otimizador de Parâmetros ADX"):
        oc1, oc2 = st.columns(2)
        params_to_opt = oc1.multiselect("Parâmetros", ["di_window","adx_window","adx_threshold","sl_atr","tp_atr"], default=["di_window","adx_window"], key="opt_adx_p")
        max_limits = {}
        with oc2:
            if "di_window" in params_to_opt: max_limits["di_window"] = st.number_input("Máx DI", 10, 100, 30, key="mx_di")
            if "adx_window" in params_to_opt: max_limits["adx_window"] = st.number_input("Máx ADX Win", 10, 100, 30, key="mx_aw")
            if "adx_threshold" in params_to_opt: max_limits["adx_threshold"] = st.number_input("Máx Threshold", 20, 60, 45, key="mx_th")
            if "sl_atr" in params_to_opt: max_limits["sl_atr"] = st.number_input("Máx Stop ATR", 1.0, 10.0, 5.0, key="mx_sl")
            if "tp_atr" in params_to_opt: max_limits["tp_atr"] = st.number_input("Máx Gain ATR", 1.0, 10.0, 8.0, key="mx_tp")
        if st.button("🚀 Iniciar Busca Exaustiva ADX"):
            with st.spinner("Processando combinações..."):
                current = {"di_window": di_window, "adx_window": adx_window, "adx_threshold": adx_threshold, "sl_atr": sl_atr, "tp_atr": tp_atr}
                st.session_state.opt_results_adx = ie.optimize_exhaustive(df, params_to_opt, current, max_limits)
                st.success(f"✅ {st.session_state.opt_results_adx['total_combinations']} combinações testadas!")
        if st.session_state.opt_results_adx:
            opt = st.session_state.opt_results_adx
            st.markdown("### 🏆 Melhor Configuração")
            rc = st.columns(len(opt['best_params']))
            for i, (k, v) in enumerate(opt['best_params'].items()):
                rc[i].metric(k.replace('_',' ').title(), f"{v:.1f}" if isinstance(v,float) else v)
            p1,p2,p3 = st.columns(3)
            p1.metric("PnL", f"{opt['metrics']['pnl']:.2f}%")
            p2.metric("Win Rate", f"{opt['metrics']['win_rate']:.1f}%")
            p3.metric("Trades", opt['metrics']['trades_count'])

# ══════════════════════════════════════════════════════════════════════════════
# TAB 2 — WYCKOFF
# ══════════════════════════════════════════════════════════════════════════════
with tab_wyckoff:
    st.subheader("📦 Wyckoff — Volume, Absorção e Fases de Mercado")

    # Métricas
    m0,m1,m2,m3,m4 = st.columns(5)
    with m0:
        if len(df_plot) >= 2:
            cp, pp = float(df_plot['Close'].iloc[-1]), float(df_plot['Close'].iloc[-2])
            var = (cp/pp-1)*100; vc = "#00cc96" if var>=0 else "#ff4b4b"
            metric_card("Preço", f"R$ {cp:.2f}", f"{var:+.2f}%", "#fff", "#30363d", vc)
        else:
            metric_card("Preço", f"R$ {float(df_plot['Close'].iloc[-1]):.2f}" if not df_plot.empty else "—")
    with m1: metric_card("Fase Wyckoff", signals_w['status'], f"Sinal: {signals_w['signal']}", signals_w['color'], signals_w['color'])
    with m2: metric_card("Win Rate", f"{bt_wyckoff['win_rate']:.1f}%", f"{bt_wyckoff['trades_count']} trades")
    with m3: metric_card("PnL Acum.", f"{bt_wyckoff['pnl']:.2f}%")
    with m4:
        avg_w = bt_wyckoff['pnl']/bt_wyckoff['trades_count'] if bt_wyckoff['trades_count']>0 else 0
        metric_card("Média/Trade", f"{avg_w:.2f}%")
    st.markdown("<br>", unsafe_allow_html=True)

    # Gráfico Wyckoff
    df_w = ie.detect_wyckoff_signals(df, lookback=int(wyckoff_lookback), climatic_std=wyckoff_std).tail(analysis_period)
    idx_w  = np.arange(len(df_w))
    dlbl_w = df_w.index.strftime(date_format)
    fig_w  = make_subplots(rows=2, cols=1, shared_xaxes=True, vertical_spacing=0.04, row_heights=[0.65, 0.35],
        subplot_titles=["Preço + Zonas Wyckoff + Trades", "Volume + Análise de Absorção"])

    fig_w.add_trace(go.Candlestick(x=idx_w, open=df_w['Open'], high=df_w['High'], low=df_w['Low'], close=df_w['Close'], name='Preço'), row=1, col=1)

    if 'res_zone' in df_w.columns and df_w['res_zone'].notna().any():
        fig_w.add_trace(go.Scatter(x=idx_w, y=df_w['res_zone'], name='Resistência', line=dict(color='rgba(255,75,75,0.5)', dash='dash', width=1)), row=1, col=1)
    if 'sup_zone' in df_w.columns and df_w['sup_zone'].notna().any():
        fig_w.add_trace(go.Scatter(x=idx_w, y=df_w['sup_zone'], name='Suporte', line=dict(color='rgba(0,204,150,0.5)', dash='dash', width=1)), row=1, col=1)

    springs = df_w[df_w.get('is_spring', pd.Series(False, index=df_w.index)).astype(bool)]
    if not springs.empty:
        fig_w.add_trace(go.Scatter(x=np.where(df_w['is_spring'])[0], y=springs['Low'],
            mode='markers+text', name='Spring 🌱', text=["S"]*len(springs), textposition="bottom center",
            marker=dict(symbol='star', size=18, color='#00ff88', line=dict(color='white',width=1))), row=1, col=1)

    upthrusts = df_w[df_w.get('is_upthrust', pd.Series(False, index=df_w.index)).astype(bool)]
    if not upthrusts.empty:
        fig_w.add_trace(go.Scatter(x=np.where(df_w['is_upthrust'])[0], y=upthrusts['High'],
            mode='markers+text', name='Upthrust 📌', text=["UT"]*len(upthrusts), textposition="top center",
            marker=dict(symbol='star', size=18, color='#ff4466', line=dict(color='white',width=1))), row=1, col=1)

    v_colors = ['#ff4b4b' if c<o else '#00cc96' for o,c in zip(df_w['Open'], df_w['Close'])]
    fig_w.add_trace(go.Bar(x=idx_w, y=df_w['Volume'], name='Volume', marker_color=v_colors, opacity=0.6), row=2, col=1)
    if 'vol_ma' in df_w.columns:
        fig_w.add_trace(go.Scatter(x=idx_w, y=df_w['vol_ma'], name='Vol MA', line=dict(color='yellow', width=1, dash='dot')), row=2, col=1)

    effort = df_w[df_w.get('effort_vs_result', pd.Series(False, index=df_w.index)).astype(bool)]
    if not effort.empty:
        fig_w.add_trace(go.Scatter(x=np.where(df_w['effort_vs_result'])[0], y=effort['Volume'],
            mode='markers', name='Absorção 🔵',
            marker=dict(symbol='circle', size=12, color='white', line=dict(color='yellow', width=2))), row=2, col=1)

    # Trades Wyckoff sobre o gráfico
    if bt_wyckoff['trades']:
        render_trade_markers(fig_w, bt_wyckoff['trades'], df_w.index, df_w['Close'], row=1, col=1)

    fig_w.update_layout(height=750, template='plotly_dark', xaxis_rangeslider_visible=False,
        hovermode='x unified', showlegend=True, legend=dict(orientation='h', y=1.06))
    fig_w.update_xaxes(tickmode='array', tickvals=idx_w[::max(1,len(idx_w)//12)], ticktext=dlbl_w[::max(1,len(idx_w)//12)])
    st.plotly_chart(fig_w, use_container_width=True)

    # Resumo + Trades
    cs, ct = st.columns([1,1])
    with cs:
        last_w = df_w.iloc[-1] if not df_w.empty else {}
        w_vol = last_w.get('climatic_vol', False)
        w_efv = last_w.get('effort_vs_result', False)
        w_spr = last_w.get('is_spring', False)
        w_upt = last_w.get('is_upthrust', False)
        st.success(f"""
        **📢 Resumo Wyckoff:**
        - **Volume:** {'⚠️ Climático (Exaustão)' if w_vol else '✅ Normal'}
        - **Absorção:** {'🔵 Detectada (Big Hands)' if w_efv else 'Não detectada'}
        - **Sinal:** {'🌱 Spring (Compra)' if w_spr else '📌 Upthrust (Venda)' if w_upt else '⏳ Aguardando setup'}
        - **Fase:** {signals_w['status']}
        """)
        with st.expander("ℹ️ Aprofundamento: Teoria e Ciclos de Richard Wyckoff"):
            st.markdown("""
            ### 🏛️ O "Composite Man" e as Mãos Fortes
            **Richard Wyckoff** mapeou o comportamento dos grandes investidores no início do século XX. O conceito central é que o mercado é movido pelo **"Operador Composto"** (Mãos Fortes), que segue ciclos repetitivos de quatro fases: **Acumulação → Markup (Alta) → Distribuição → Markdown (Baixa)**.

            ### 📜 As 3 Leis Universais
            1.  **Oferta vs Procura:** O motor primordial dos preços.
            2.  **Causa vs Efeito:** O tamanho da lateralização (Causa) determina a magnitude da tendência seguinte (Efeito).
            3.  **Esforço vs Resultado:** Medido pelo Volume. Se o Volume é imenso mas o preço não rompe, há **Absorção** institucional.

            ### 🗺️ Anatomia do Setup (Sinais no Gráfico)
            - **Spring (🌱):** A "mola". É um rompimento falso de suporte projetado para capturar a liquidez (stops) de traders de varejo antes de um rali forte.
            - **Upthrust (📌):** O inverso do Spring. Ocorre no topo de uma lateralização para induzir compras erradas antes de um colapso.
            - **Absorção (🔵):** Quando o volume sobe drasticamente em candles pequenos perto de suportes/resistências. Indica que o "Composite Man" está aceitando todas as ordens para virar a mão.
            - **Zonas de Suporte/Resistência:** Marcadas no gráfico como as fronteiras do "Trading Range" de Wyckoff.
            """)
    with ct:
        if bt_wyckoff['trades']:
            with st.expander(f"📋 Trades Wyckoff ({bt_wyckoff['trades_count']} registros)", expanded=True):
                t_df = pd.DataFrame(bt_wyckoff['trades'])
                t_df['entry_time'] = t_df['entry_time'].dt.strftime('%d/%m/%y %H:%M')
                t_df['exit_time']  = t_df['exit_time'].dt.strftime('%d/%m/%y %H:%M')
                st.dataframe(t_df[['type','result','pnl','entry_time','exit_time']].style.format({"pnl":"{:.2f}%"}).background_gradient(subset=['pnl'], cmap='RdYlGn'), use_container_width=True)
        else:
            st.warning("Nenhum trade gerado. Reduza o Lookback ou a Sensibilidade na sidebar.")

    # Otimizador Wyckoff
    with st.expander("🚀 Otimizador de Parâmetros Wyckoff"):
        st.write("Selecione quais parâmetros você deseja otimizar e defina os limites.")
        wc1, wc2 = st.columns(2)
        wyckoff_opt_params = wc1.multiselect("Parâmetros para Otimizar", 
            options=["lookback", "climatic_std", "sl_atr", "tp_atr"], 
            default=["lookback", "climatic_std"], key="opt_w_p")
        
        w_max_limits = {}
        with wc2:
            if "lookback" in wyckoff_opt_params: w_max_limits["lookback"] = st.number_input("Lookback Máx", 10, 100, 40, key="mx_w_lb")
            if "climatic_std" in wyckoff_opt_params: w_max_limits["climatic_std"] = st.number_input("Std Máx", 1.0, 5.0, 4.0, key="mx_w_std")
            if "sl_atr" in wyckoff_opt_params: w_max_limits["sl_atr"] = st.number_input("Stop ATR Máx", 1.0, 5.0, 3.0, key="mx_w_sl")
            if "tp_atr" in wyckoff_opt_params: w_max_limits["tp_atr"] = st.number_input("Gain ATR Máx", 1.0, 10.0, 6.0, key="mx_w_tp")

        if st.button("🚀 Iniciar Otimização Wyckoff"):
            with st.spinner("Processando combinações..."):
                w_current = {"lookback": int(wyckoff_lookback), "climatic_std": wyckoff_std, "sl_atr": sl_atr, "tp_atr": tp_atr}
                st.session_state.opt_results_wyckoff = ie.optimize_exhaustive_wyckoff(df, wyckoff_opt_params, w_current, w_max_limits)
                st.success(f"✅ Otimização finalizada! Testadas {st.session_state.opt_results_wyckoff['total_combinations']} combinações.")
        
        if st.session_state.opt_results_wyckoff:
            opt_w = st.session_state.opt_results_wyckoff
            st.markdown("### 🏆 Melhor Configuração Wyckoff")
            rcw = st.columns(len(opt_w['best_params']))
            for i, (k, v) in enumerate(opt_w['best_params'].items()):
                rcw[i].metric(k.replace('_',' ').title(), f"{v:.1f}" if isinstance(v,float) else v)
            p1,p2,p3 = st.columns(3)
            p1.metric("PnL", f"{opt_w['metrics']['pnl']:.2f}%")
            p2.metric("Win Rate", f"{opt_w['metrics']['win_rate']:.1f}%")
            p3.metric("Trades", opt_w['metrics']['trades_count'])
            st.info("*Aplique os valores acima na Sidebar.")

# ══════════════════════════════════════════════════════════════════════════════
# TAB 3 — ICT / SMART MONEY
# ══════════════════════════════════════════════════════════════════════════════
with tab_ict:
    st.subheader("🕯️ ICT / Smart Money — FVG, Order Blocks & Liquidity")

    # Métricas
    m0,m1,m2,m3,m4 = st.columns(5)
    with m0:
        if len(df_plot) >= 2:
            cp, pp = float(df_plot['Close'].iloc[-1]), float(df_plot['Close'].iloc[-2])
            var = (cp/pp-1)*100; vc = "#00cc96" if var>=0 else "#ff4b4b"
            metric_card("Preço", f"R$ {cp:.2f}", f"{var:+.2f}%", "#fff", "#30363d", vc)
        else:
            metric_card("Preço", f"R$ {float(df_plot['Close'].iloc[-1]):.2f}" if not df_plot.empty else "—")
    with m1: metric_card("SMT Index", signals_i['status'], f"Sinal: {signals_i['signal']}", signals_i['color'], signals_i['color'])
    with m2: metric_card("Win Rate", f"{bt_ict['win_rate']:.1f}%", f"{bt_ict['trades_count']} trades")
    with m3: metric_card("PnL Acum.", f"{bt_ict['pnl']:.2f}%")
    with m4:
        avg_i = bt_ict['pnl']/bt_ict['trades_count'] if bt_ict['trades_count']>0 else 0
        metric_card("Média/Trade", f"{avg_i:.2f}%")
    st.markdown("<br>", unsafe_allow_html=True)

    # Gráfico ICT
    df_i  = ie.detect_ict_signals(df, lookback=int(ict_lookback), tolerance=ict_tolerance).tail(analysis_period)
    idx_i  = np.arange(len(df_i))
    dlbl_i = df_i.index.strftime(date_format)

    fig_i = go.Figure()

    # FVG como shapes
    shapes_i = []
    bull_fvg_idx = np.where(df_i.get('bull_fvg', pd.Series(False, index=df_i.index)))[0]
    for idx in bull_fvg_idx:
        if idx < len(df_i):
            bot = float(df_i['fvg_bull_bottom'].iloc[idx]) if 'fvg_bull_bottom' in df_i.columns else float(df_i['Low'].iloc[idx])
            top = float(df_i['fvg_bull_top'].iloc[idx]) if 'fvg_bull_top' in df_i.columns else float(df_i['High'].iloc[idx])
            shapes_i.append(dict(type="rect", x0=float(idx-0.4), y0=bot, x1=float(idx+2.4), y1=top,
                fillcolor="rgba(0,204,150,0.25)", line=dict(color="rgba(0,204,150,0.6)", width=1), layer="below"))

    bear_fvg_idx = np.where(df_i.get('bear_fvg', pd.Series(False, index=df_i.index)))[0]
    for idx in bear_fvg_idx:
        if idx < len(df_i):
            bot = float(df_i['fvg_bear_bottom'].iloc[idx]) if 'fvg_bear_bottom' in df_i.columns else float(df_i['Low'].iloc[idx])
            top = float(df_i['fvg_bear_top'].iloc[idx]) if 'fvg_bear_top' in df_i.columns else float(df_i['High'].iloc[idx])
            shapes_i.append(dict(type="rect", x0=float(idx-0.4), y0=bot, x1=float(idx+2.4), y1=top,
                fillcolor="rgba(255,75,75,0.25)", line=dict(color="rgba(255,75,75,0.6)", width=1), layer="below"))

    fig_i.update_layout(shapes=shapes_i)
    fig_i.add_trace(go.Candlestick(x=idx_i, open=df_i['Open'], high=df_i['High'], low=df_i['Low'], close=df_i['Close'], name='Preço'))

    # Order Blocks
    bull_ob = df_i[df_i.get('bull_ob', pd.Series(False, index=df_i.index)).astype(bool)]
    if not bull_ob.empty:
        fig_i.add_trace(go.Scatter(x=np.where(df_i['bull_ob'])[0], y=bull_ob['Low'],
            mode='markers+text', name='Bull OB 🟢', text=["OB"]*len(bull_ob), textposition="bottom center",
            marker=dict(symbol='square', size=14, color='rgba(0,255,136,0.8)', line=dict(color='white',width=1))))

    bear_ob = df_i[df_i.get('bear_ob', pd.Series(False, index=df_i.index)).astype(bool)]
    if not bear_ob.empty:
        fig_i.add_trace(go.Scatter(x=np.where(df_i['bear_ob'])[0], y=bear_ob['High'],
            mode='markers+text', name='Bear OB 🔴', text=["OB"]*len(bear_ob), textposition="top center",
            marker=dict(symbol='square', size=14, color='rgba(255,68,102,0.8)', line=dict(color='white',width=1))))

    # Liquidity Pools
    liq_t = df_i[df_i.get('liq_pool_top', pd.Series(False, index=df_i.index)).astype(bool)]
    if not liq_t.empty:
        fig_i.add_trace(go.Scatter(x=np.where(df_i['liq_pool_top'])[0], y=liq_t['High'],
            mode='markers', name='Liquidez Topo 💧',
            marker=dict(symbol='circle-open', size=16, color='cyan', line=dict(width=2))))

    liq_b = df_i[df_i.get('liq_pool_bottom', pd.Series(False, index=df_i.index)).astype(bool)]
    if not liq_b.empty:
        fig_i.add_trace(go.Scatter(x=np.where(df_i['liq_pool_bottom'])[0], y=liq_b['Low'],
            mode='markers', name='Liquidez Fundo 💧',
            marker=dict(symbol='circle-open', size=16, color='magenta', line=dict(width=2))))

    # Trades ICT
    if bt_ict['trades']:
        render_trade_markers(fig_i, bt_ict['trades'], df_i.index, df_i['Close'], is_scatter=True)

    fig_i.update_layout(height=720, template='plotly_dark', xaxis_rangeslider_visible=False,
        hovermode='x unified', showlegend=True, legend=dict(orientation='h', y=1.06))
    fig_i.update_xaxes(tickmode='array', tickvals=idx_i[::max(1,len(idx_i)//12)], ticktext=dlbl_i[::max(1,len(idx_i)//12)])
    st.plotly_chart(fig_i, use_container_width=True)

    # Resumo + Trades ICT
    ci_s, ci_t = st.columns([1,1])
    with ci_s:
        last_i = df_i.iloc[-1] if not df_i.empty else {}
        has_fvg = last_i.get('bull_fvg', False) or last_i.get('bear_fvg', False)
        has_ob  = last_i.get('bull_ob', False) or last_i.get('bear_ob', False)
        has_liq = last_i.get('liq_pool_top', False) or last_i.get('liq_pool_bottom', False)
        st.warning(f"""
        **📢 Resumo ICT / Smart Money:**
        - **Fair Value Gap (FVG):** {'⚡ Ativo — Zona de Desequilíbrio' if has_fvg else '✅ Sem FVG recente'}
        - **Order Block (OB):** {'🧱 Detectado — Alta probabilidade' if has_ob else 'Aguardando formação'}
        - **Liquidez:** {'💧 Topo/fundo duplo visível' if has_liq else 'Baixa liquidez na região'}
        - **Fase:** {signals_i['status']} → **{signals_i['signal']}**
        """)
        with st.expander("ℹ️ Aprofundamento: ICT e Smart Money Concepts (SMC)"):
            st.markdown("""
            ### 🏛️ O Algoritmo de Entrega de Preço (IPDA)
            O sistema **ICT (Inner Circle Trader)**, criado por **Michael J. Huddleston**, afirma que o mercado financeiro é controlado por um algoritmo central das instituições (IPDA) projetado para buscar dois objetivos: **Liquidez** e **Rebalanceamento**.

            ### 🕯️ Pilares Técnicos do Smart Money
            1.  **Fair Value Gap (FVG):** Um desequilíbrio (Imbalance) onde o preço se moveu tão rápido que não houve negociação eficiente em todos os níveis. O preço é "atraído" de volta para essas zonas sombreadas para mitigar o vácuo.
            2.  **Order Block (OB):** Zonas de alta probabilidade onde instituições iniciaram um movimento impulsivo. São os "rastros de pegada" das mãos fortes.
            3.  **Liquidity Sweep:** O mercado frequentemente viola topos/fundos anteriores (Liquidity Pools) apenas para coletar stops e então reverter.

            ### 💡 Interpretando os Sinais ICT
            - **Reteste de FVG:** Quando o preço entra na zona sombreada do FVG e começa a rejeitar, é um sinal clássico de entrada a favor da estrutura.
            - **Order Blocks (🟢/🔴):** Funcionam como "ímãs" de preço. Se o preço toca um OB verde e reage positivamente com um rompimento de estrutura, a probabilidade de alta é superior a 70%.
            - **Divergência SMT:** Uma ferramenta avançada que detecta quando um ativo correlacionado (ex: BTC vs ETH) falha em fazer um novo topo enquanto o outro faz, sinalizando uma reversão iminente.
            """)
    with ci_t:
        if bt_ict['trades']:
            with st.expander(f"📋 Trades ICT ({bt_ict['trades_count']} registros)", expanded=True):
                t_df = pd.DataFrame(bt_ict['trades'])
                t_df['entry_time'] = t_df['entry_time'].dt.strftime('%d/%m/%y %H:%M')
                t_df['exit_time']  = t_df['exit_time'].dt.strftime('%d/%m/%y %H:%M')
                st.dataframe(t_df[['type','result','pnl','entry_time','exit_time']].style.format({"pnl":"{:.2f}%"}).background_gradient(subset=['pnl'], cmap='RdYlGn'), use_container_width=True)
        else:
            st.warning("Nenhum trade gerado. Reduza o Lookback ou Tolerância na sidebar.")

    # Otimizador ICT
    with st.expander("🚀 Otimizador de Parâmetros ICT"):
        st.write("Selecione quais parâmetros você deseja otimizar e defina os limites.")
        ic1, ic2 = st.columns(2)
        ict_opt_params = ic1.multiselect("Parâmetros para Otimizar", 
            options=["lookback", "tolerance", "sl_atr", "tp_atr"], 
            default=["lookback", "tolerance"], key="opt_i_p")
        
        i_max_limits = {}
        with ic2:
            if "lookback" in ict_opt_params: i_max_limits["lookback"] = st.number_input("Lookback Máx", 5, 50, 20, key="mx_i_lb")
            if "tolerance" in ict_opt_params: st.info("Tolerância será testada fixamente entre 0.2% e 1.5%")
            if "sl_atr" in ict_opt_params: i_max_limits["sl_atr"] = st.number_input("Stop ATR Máx", 1.0, 5.0, 3.0, key="mx_i_sl")
            if "tp_atr" in ict_opt_params: i_max_limits["tp_atr"] = st.number_input("Gain ATR Máx", 1.0, 10.0, 6.0, key="mx_i_tp")

        if st.button("🚀 Iniciar Otimização ICT"):
            with st.spinner("Processando combinações..."):
                i_current = {"lookback": int(ict_lookback), "tolerance": ict_tolerance, "sl_atr": sl_atr, "tp_atr": tp_atr}
                st.session_state.opt_results_ict = ie.optimize_exhaustive_ict(df, ict_opt_params, i_current, i_max_limits)
                st.success(f"✅ Otimização finalizada! Testadas {st.session_state.opt_results_ict['total_combinations']} combinações.")
        
        if st.session_state.opt_results_ict:
            opt_i = st.session_state.opt_results_ict
            st.markdown("### 🏆 Melhor Configuração ICT")
            rci = st.columns(len(opt_i['best_params']))
            for i, (k, v) in enumerate(opt_i['best_params'].items()):
                val_str = f"{v*100:.2f}%" if k == "tolerance" else f"{v:.1f}" if isinstance(v,float) else v
                rci[i].metric(k.replace('_',' ').title(), val_str)
            p1,p2,p3 = st.columns(3)
            p1.metric("PnL", f"{opt_i['metrics']['pnl']:.2f}%")
            p2.metric("Win Rate", f"{opt_i['metrics']['win_rate']:.1f}%")
            p3.metric("Trades", opt_i['metrics']['trades_count'])
            st.info("*Aplique os valores acima na Sidebar.")

# ── REPLAY LOOP ────────────────────────────────────────────────────────────────
if st.session_state.replay_active and st.session_state.replay_idx < len(df_raw):
    time.sleep(st.session_state.replay_speed)
    st.session_state.replay_idx += 1
    st.rerun()
