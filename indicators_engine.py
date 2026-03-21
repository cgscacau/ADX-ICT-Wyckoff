import pandas as pd
import numpy as np
import re
from typing import Dict, Any, List, Optional

def normalize_ticker(symbol: str) -> str:
    """
    Normaliza tickers para BR (PETR4 -> PETR4.SA), US e Cripto (BTC -> BTC-USD).
    """
    if not symbol:
        return symbol
    s = symbol.upper().strip()
    
    if s.endswith(".SA") or s.endswith("-USD"):
        return s
        
    crypto_list = ["BTC", "ETH", "SOL", "ADA", "DOT", "LINK", "XRP", "LTC", "BCH"]
    if s in crypto_list:
        return f"{s}-USD"
        
    # Padrão B3: 4 letras + números (ex: PETR4, ABCB10, BOVA11)
    if re.match(r"^[A-Z]{4}[0-9]{1,2}$", s):
        return f"{s}.SA"
        
    return s

def wilders_smoothing(series: pd.Series, period: int) -> pd.Series:
    """Implementa a suavização de Wilder usando EWM."""
    return series.ewm(alpha=1/period, adjust=False).mean()

import itertools

def calculate_dmi(df: pd.DataFrame, di_period: int = 14, adx_period: int = 14) -> pd.DataFrame:
    """
    Calcula o indicador DMI (DI+, DI-, ADX) e ATR.
    """
    df = df.copy()
    if isinstance(df.columns, pd.MultiIndex):
        df.columns = df.columns.get_level_values(0)

    df = df.dropna()
    if df.empty: return df
    
    high, low, close = df['High'], df['Low'], df['Close']

    # 1. ATR
    t1 = high - low
    t2 = abs(high - close.shift(1))
    t3 = abs(low - close.shift(1))
    tr = pd.concat([t1, t2, t3], axis=1).max(axis=1)
    df['ATR'] = wilders_smoothing(tr, di_period)

    # DM
    up_move = high - high.shift(1)
    down_move = low.shift(1) - low
    dm_plus = np.where((up_move > down_move) & (up_move > 0), up_move, 0)
    dm_minus = np.where((down_move > up_move) & (down_move > 0), down_move, 0)
    
    # DI
    atr_smooth = wilders_smoothing(tr, di_period)
    smooth_dm_plus = wilders_smoothing(pd.Series(dm_plus, index=df.index), di_period)
    smooth_dm_minus = wilders_smoothing(pd.Series(dm_minus, index=df.index), di_period)

    df['DI+'] = 100 * (smooth_dm_plus / atr_smooth)
    df['DI-'] = 100 * (smooth_dm_minus / atr_smooth)

    # ADX
    dx = 100 * abs(df['DI+'] - df['DI-']) / (df['DI+'] + df['DI-'])
    df['ADX'] = wilders_smoothing(dx, adx_period)

    # --- FIX INITIALIZATION SPIKES (BURN-IN) ---
    # Os primeiros candles de qualquer indicador com suavização são instáveis.
    # Vamos anular o 'head' para que a limpeza posterior (dropna) remova esses lixos.
    df.iloc[:di_period, df.columns.get_indexer(['DI+', 'DI-', 'ATR'])] = np.nan
    df.iloc[:di_period + adx_period, df.columns.get_indexer(['ADX'])] = np.nan

    return df

def get_dmi_signals(df: pd.DataFrame, adx_threshold: float = 32) -> Dict[str, Any]:
    """Retorna sinais do último candle."""
    if len(df) < 2:
        return {
            "trend": "Indefinida", "strength": "Fraca", "signal": "Nenhum", "kick": False,
            "adx": 0, "di_plus": 0, "di_minus": 0, "atr": 0
        }

    last = df.iloc[-1]
    prev = df.iloc[-2]
    
    trend = "ALTA" if last['DI+'] > last['DI-'] else "BAIXA"
    strength = "FORTE" if last['ADX'] > adx_threshold else "FRACA"
    
    signal = "Nenhum"
    if prev['DI+'] <= prev['DI-'] and last['DI+'] > last['DI-']: signal = "COMPRA"
    elif prev['DI-'] <= prev['DI+'] and last['DI-'] > last['DI+']: signal = "VENDA"
    
    kick = False
    if prev['ADX'] > adx_threshold and last['ADX'] < prev['ADX']:
        if len(df) >= 3 and prev['ADX'] > df.iloc[-3]['ADX']:
            kick = True
                
    return {
        "trend": trend, "strength": strength, "signal": signal, "kick": kick,
        "adx": last['ADX'], "di_plus": last['DI+'], "di_minus": last['DI-'], "atr": last['ATR']
    }

def detect_historical_kicks(df: pd.DataFrame, adx_threshold: float = 32) -> pd.Series:
    if 'ADX' not in df.columns: return pd.Series([False]*len(df), index=df.index)
    adx = df['ADX']
    return (adx < adx.shift(1)) & (adx.shift(1) > adx.shift(2)) & (adx.shift(1) > adx_threshold)

def run_system_backtest(df: pd.DataFrame, di_period: int, adx_period: int, 
                        adx_threshold: float, sl_atr: float, tp_atr: float) -> Dict[str, Any]:
    """Backtest com gestão de risco ATR."""
    temp_df = calculate_dmi(df, di_period, adx_period).dropna()
    if len(temp_df) < 2: return {"pnl": 0, "win_rate": 0, "trades_count": 0, "trades": []}
    
    closes, highs, lows = temp_df['Close'].values, temp_df['High'].values, temp_df['Low'].values
    di_plus, di_minus, adx, atr = temp_df['DI+'].values, temp_df['DI-'].values, temp_df['ADX'].values, temp_df['ATR'].values
    times = temp_df.index
    
    trades, in_pos = [], None
    entry_p, stop_p, tp_p, entry_t = 0.0, 0.0, 0.0, None
    
    for i in range(1, len(temp_df)):
        if in_pos is None:
            if di_plus[i] > di_minus[i] and di_plus[i-1] <= di_minus[i-1] and adx[i] > adx_threshold:
                in_pos, entry_p, entry_t = "LONG", closes[i], times[i]
                stop_p, tp_p = entry_p - (atr[i] * sl_atr), entry_p + (atr[i] * tp_atr)
            elif di_minus[i] > di_plus[i] and di_minus[i-1] <= di_plus[i-1] and adx[i] > adx_threshold:
                in_pos, entry_p, entry_t = "SHORT", closes[i], times[i]
                stop_p, tp_p = entry_p + (atr[i] * sl_atr), entry_p - (atr[i] * tp_atr)
        elif in_pos == "LONG":
            if lows[i] <= stop_p:
                trades.append({"type": "LONG", "pnl": (stop_p / entry_p - 1)*100, "result": "LOSS", "entry_time": entry_t, "exit_time": times[i]})
                in_pos = None
            elif highs[i] >= tp_p:
                trades.append({"type": "LONG", "pnl": (tp_p / entry_p - 1)*100, "result": "WIN", "entry_time": entry_t, "exit_time": times[i]})
                in_pos = None
            elif di_minus[i] > di_plus[i]:
                trades.append({"type": "LONG", "pnl": (closes[i] / entry_p - 1)*100, "result": "EXIT", "entry_time": entry_t, "exit_time": times[i]})
                in_pos = None
        elif in_pos == "SHORT":
            if highs[i] >= stop_p:
                trades.append({"type": "SHORT", "pnl": (entry_p / stop_p - 1)*100, "result": "LOSS", "entry_time": entry_t, "exit_time": times[i]})
                in_pos = None
            elif lows[i] <= tp_p:
                trades.append({"type": "SHORT", "pnl": (entry_p / tp_p - 1)*100, "result": "WIN", "entry_time": entry_t, "exit_time": times[i]})
                in_pos = None
            elif di_plus[i] > di_minus[i]:
                trades.append({"type": "SHORT", "pnl": (entry_p / closes[i] - 1)*100, "result": "EXIT", "entry_time": entry_t, "exit_time": times[i]})
                in_pos = None

    if not trades: return {"pnl": 0, "win_rate": 0, "trades_count": 0, "trades": []}
    pnl = sum([t['pnl'] for t in trades])
    win_rate = (len([t for t in trades if t['pnl'] > 0]) / len(trades)) * 100
    return {"pnl": pnl, "win_rate": win_rate, "trades_count": len(trades), "trades": trades}

def optimize_exhaustive(df: pd.DataFrame, 
                        params_to_opt: List[str],
                        current_params: Dict[str, Any],
                        max_limits: Dict[str, int]) -> Dict[str, Any]:
    """
    Otimizador Universal Exaustivo.
    params_to_opt: Lista de chaves (di_window, adx_window, adx_threshold, sl_atr, tp_atr)
    current_params: Valores atuais para os que NÃO forem otimizados.
    max_limits: Limite superior para a busca (ex: {"di_window": 30}).
    """
    # Define ranges de busca
    ranges = {}
    for p in ["di_window", "adx_window"]:
        ranges[p] = range(5, max_limits.get(p, 21) + 1, 3) if p in params_to_opt else [current_params[p]]
    
    ranges["adx_threshold"] = range(15, max_limits.get("adx_threshold", 40) + 1, 5) if "adx_threshold" in params_to_opt else [current_params["adx_threshold"]]
    
    # Para ATR multiplicadores, usamos passos de 0.5
    for p in ["sl_atr", "tp_atr"]:
        if p in params_to_opt:
            start = 1.0 if p == "sl_atr" else 1.5
            end = float(max_limits.get(p, 5))
            ranges[p] = np.arange(start, end + 0.1, 1.0) # Passo de 1.0 para manter rapidez
        else:
            ranges[p] = [current_params[p]]

    keys = list(ranges.keys())
    combinations = list(itertools.product(*[ranges[k] for k in keys]))
    
    best_res = {"pnl": -9999}
    best_config = {}

    for combo in combinations:
        c = dict(zip(keys, combo))
        res = run_system_backtest(df, int(c['di_window']), int(c['adx_window']), 
                                  float(c['adx_threshold']), float(c['sl_atr']), float(c['tp_atr']))
        if res['pnl'] > best_res['pnl']:
            best_res = res
            best_config = c
            
    return {
        "best_params": best_config,
        "metrics": best_res,
        "total_combinations": len(combinations)
    }

def optimize_exhaustive_wyckoff(df: pd.DataFrame, params_to_opt: List[str], current_params: Dict[str, Any], max_limits: Dict[str, Any]) -> Dict[str, Any]:
    """Otimização exaustiva para Wyckoff."""
    ranges = {}
    ranges["lookback"] = range(10, int(max_limits.get("lookback", 40)) + 1, 10) if "lookback" in params_to_opt else [current_params["lookback"]]
    ranges["climatic_std"] = np.arange(1.5, float(max_limits.get("climatic_std", 4.0)) + 0.1, 0.5) if "climatic_std" in params_to_opt else [current_params["climatic_std"]]
    ranges["sl_atr"] = np.arange(1.0, float(max_limits.get("sl_atr", 5.0)) + 0.1, 1.0) if "sl_atr" in params_to_opt else [current_params["sl_atr"]]
    ranges["tp_atr"] = np.arange(2.0, float(max_limits.get("tp_atr", 8.0)) + 0.1, 1.5) if "tp_atr" in params_to_opt else [current_params["tp_atr"]]

    keys = list(ranges.keys())
    combinations = list(itertools.product(*[ranges[k] for k in keys]))
    best_res, best_config = {"pnl": -9999}, {}

    for combo in combinations:
        c = dict(zip(keys, combo))
        res = run_wyckoff_backtest(df, lookback=int(c['lookback']), climatic_std=float(c['climatic_std']), sl_atr=float(c['sl_atr']), tp_atr=float(c['tp_atr']))
        if res['pnl'] > best_res['pnl']:
            best_res, best_config = res, c
    
    return {"best_params": best_config, "metrics": best_res, "total_combinations": len(combinations)}

def optimize_exhaustive_ict(df: pd.DataFrame, params_to_opt: List[str], current_params: Dict[str, Any], max_limits: Dict[str, Any]) -> Dict[str, Any]:
    """Otimização exaustiva para ICT."""
    ranges = {}
    ranges["lookback"] = range(3, int(max_limits.get("lookback", 20)) + 1, 3) if "lookback" in params_to_opt else [current_params["lookback"]]
    ranges["tolerance"] = [0.002, 0.005, 0.01, 0.015] if "tolerance" in params_to_opt else [current_params["tolerance"]]
    ranges["sl_atr"] = np.arange(1.0, float(max_limits.get("sl_atr", 5.0)) + 0.1, 1.0) if "sl_atr" in params_to_opt else [current_params["sl_atr"]]
    ranges["tp_atr"] = np.arange(2.0, float(max_limits.get("tp_atr", 8.0)) + 0.1, 1.5) if "tp_atr" in params_to_opt else [current_params["tp_atr"]]

    keys = list(ranges.keys())
    combinations = list(itertools.product(*[ranges[k] for k in keys]))
    best_res, best_config = {"pnl": -9999}, {}

    for combo in combinations:
        c = dict(zip(keys, combo))
        res = run_ict_backtest(df, lookback=int(c['lookback']), tolerance=float(c['tolerance']), sl_atr=float(c['sl_atr']), tp_atr=float(c['tp_atr']))
        if res['pnl'] > best_res['pnl']:
            best_res, best_config = res, c
            
    return {"best_params": best_config, "metrics": best_res, "total_combinations": len(combinations)}

def detect_wyckoff_signals(df: pd.DataFrame, lookback: int = 20, climatic_std: float = 2.5) -> pd.DataFrame:
    """Implementa lógica de Wyckoff: Volume Climático, Esforço vs Resultado e Spring/Upthrust."""
    df = df.copy()
    
    # Inicializa colunas para evitar KeyError em dataframes pequenos
    for col in ['climatic_vol', 'effort_vs_result', 'is_spring', 'is_upthrust', 'vol_ma', 'vol_std', 'body_size', 'candle_range', 'res_zone', 'sup_zone']:
        df[col] = False if 'vol' not in col else 0.0

    if len(df) < lookback + 1: return df
    
    # 1. Volume Climático
    df['vol_ma'] = df['Volume'].rolling(lookback).mean()
    df['vol_std'] = df['Volume'].rolling(lookback).std()
    df['climatic_vol'] = df['Volume'] > (df['vol_ma'] + climatic_std * df['vol_std'])
    
    # 2. Esforço vs Resultado (Volume alto e corpo pequeno)
    df['body_size'] = abs(df['Close'] - df['Open'])
    df['candle_range'] = df['High'] - df['Low']
    df['effort_vs_result'] = df['climatic_vol'] & (df['body_size'] < (df['candle_range'] * 0.3))
    
    # 3. Zonas de Consolidação
    df['res_zone'] = df['High'].rolling(lookback).max()
    df['sup_zone'] = df['Low'].rolling(lookback).min()
    
    # 4. Spring e Upthrust
    df['is_spring'] = (df['Low'] < df['sup_zone'].shift(1)) & (df['Close'] > df['sup_zone'].shift(1)) & (df['Volume'] > df['vol_ma'])
    df['is_upthrust'] = (df['High'] > df['res_zone'].shift(1)) & (df['Close'] < df['res_zone'].shift(1)) & (df['Volume'] > df['vol_ma'])
    
    return df

def run_wyckoff_backtest(df: pd.DataFrame, 
                          lookback: int = 20, 
                          climatic_std: float = 2.5,
                          sl_atr: float = 2.0, 
                          tp_atr: float = 4.0) -> Dict[str, Any]:
    """Backtest para estratégia Wyckoff."""
    df_w = detect_wyckoff_signals(df, lookback, climatic_std)
    df_w['atr'] = (df_w['High'] - df_w['Low']).rolling(14).mean()
    
    trades = []
    in_position = False
    
    for i in range(lookback + 1, len(df_w)):
        row = df_w.iloc[i]
        
        if not in_position:
            # Entrada: Spring ou Absorção no fundo
            if row['is_spring'] or (row['effort_vs_result'] and row['Close'] < row['sup_zone']):
                entry_price = row['Close']
                trades.append({
                    "entry_time": df_w.index[i],
                    "entry_price": entry_price,
                    "type": "LONG",
                    "sl": entry_price - row['atr'] * sl_atr,
                    "tp": entry_price + row['atr'] * tp_atr
                })
                in_position = True
        else:
            # Saída: Upthrust ou Stop/Gain
            current_trade = trades[-1]
            if row['High'] >= current_trade['tp'] or row['Low'] <= current_trade['sl'] or row['is_upthrust']:
                exit_price = current_trade['tp'] if row['High'] >= current_trade['tp'] else current_trade['sl'] if row['Low'] <= current_trade['sl'] else row['Close']
                current_trade.update({
                    "exit_time": df_w.index[i],
                    "exit_price": exit_price,
                    "result": "GAIN" if exit_price > current_trade['entry_price'] else "LOSS",
                    "pnl": ((exit_price / current_trade['entry_price']) - 1) * 100
                })
                in_position = False

    trades = [t for t in trades if 'pnl' in t]
    if not trades: return {"pnl": 0, "win_rate": 0, "trades_count": 0, "trades": []}
    pnl = sum([t['pnl'] for t in trades])
    win_rate = (len([t for t in trades if t['pnl'] > 0]) / len(trades)) * 100
    return {"pnl": pnl, "win_rate": win_rate, "trades_count": len(trades), "trades": trades}

def detect_ict_signals(df: pd.DataFrame, lookback: int = 5, tolerance: float = 0.005) -> pd.DataFrame:
    """Implementa lógica ICT: Fair Value Gaps (FVG) e Order Blocks (OB)."""
    df = df.copy()
    
    # Inicializa colunas para evitar KeyError
    for col in ['bull_fvg', 'bear_fvg', 'fvg_bull_top', 'fvg_bull_bottom', 'fvg_bear_top', 'fvg_bear_bottom', 
                'bull_ob', 'bear_ob', 'liq_pool_top', 'liq_pool_bottom']:
        df[col] = False

    if len(df) < lookback + 2: return df
    
    # 1. Fair Value Gaps (FVG)
    df['bull_fvg'] = (df['High'].shift(2) < df['Low'])
    df['fvg_bull_top'] = df['Low']
    df['fvg_bull_bottom'] = df['High'].shift(2)
    
    df['bear_fvg'] = (df['Low'].shift(2) > df['High'])
    df['fvg_bear_top'] = df['Low'].shift(2)
    df['fvg_bear_bottom'] = df['High']
    
    # 2. Order Blocks (OB)
    df['is_down'] = df['Close'] < df['Open']
    df['is_up'] = df['Close'] > df['Open']
    df['bull_ob'] = df['is_down'].shift(1) & df['is_up'] & (df['Close'] > df['High'].shift(1))
    df['bear_ob'] = df['is_up'].shift(1) & df['is_down'] & (df['Close'] < df['Low'].shift(1))
    
    # 3. Liquidity Pools
    df['prev_high'] = df['High'].shift(1).rolling(lookback).max()
    df['prev_low'] = df['Low'].shift(1).rolling(lookback).min()
    df['liq_pool_top'] = abs(df['High'] / df['prev_high'] - 1) < tolerance
    df['liq_pool_bottom'] = abs(df['Low'] / df['prev_low'] - 1) < tolerance
    
    return df

def run_ict_backtest(df: pd.DataFrame, 
                     lookback: int = 5, 
                     tolerance: float = 0.005,
                     sl_atr: float = 2.0, 
                     tp_atr: float = 4.0) -> Dict[str, Any]:
    """Backtest para estratégia ICT."""
    df_i = detect_ict_signals(df, lookback, tolerance)
    df_i['atr'] = (df_i['High'] - df_i['Low']).rolling(14).mean()
    
    trades = []
    in_position = False
    
    for i in range(10, len(df_i)):
        row = df_i.iloc[i]
        
        if not in_position:
            # Entrada: Preço toca um Order Block de alta ou completa um FVG
            if row['bull_ob'] or row['bull_fvg']:
                entry_price = row['Close']
                trades.append({
                    "entry_time": df_i.index[i],
                    "entry_price": entry_price,
                    "type": "LONG",
                    "sl": entry_price - row['atr'] * sl_atr,
                    "tp": entry_price + row['atr'] * tp_atr
                })
                in_position = True
        else:
            current_trade = trades[-1]
            if row['High'] >= current_trade['tp'] or row['Low'] <= current_trade['sl'] or row['bear_ob']:
                exit_price = current_trade['tp'] if row['High'] >= current_trade['tp'] else current_trade['sl'] if row['Low'] <= current_trade['sl'] else row['Close']
                current_trade.update({
                    "exit_time": df_i.index[i],
                    "exit_price": exit_price,
                    "result": "GAIN" if exit_price > current_trade['entry_price'] else "LOSS",
                    "pnl": ((exit_price / current_trade['entry_price']) - 1) * 100
                })
                in_position = False

    trades = [t for t in trades if 'pnl' in t]
    if not trades: return {"pnl": 0, "win_rate": 0, "trades_count": 0, "trades": []}
    pnl = sum([t['pnl'] for t in trades])
    win_rate = (len([t for t in trades if t['pnl'] > 0]) / len(trades)) * 100
    return {"pnl": pnl, "win_rate": win_rate, "trades_count": len(trades), "trades": trades}

def get_wyckoff_signals(df: pd.DataFrame, lookback: int = 20, climatic_std: float = 2.5) -> Dict[str, Any]:
    df_w = detect_wyckoff_signals(df, lookback, climatic_std)
    if df_w.empty: return {"status": "Sem Dados", "signal": "Nenhum", "color": "#8b949e"}
    last = df_w.iloc[-1]
    if last['is_spring']: return {"status": "Acumulação (Spring)", "signal": "COMPRA", "color": "#00cc96"}
    if last['effort_vs_result']: return {"status": "Absorção", "signal": "COMPRA", "color": "#00cc96"}
    if last['is_upthrust']: return {"status": "Distribuição (UT)", "signal": "VENDA", "color": "#ff4b4b"}
    return {"status": "Neutro / Lateral", "signal": "Aguardar", "color": "#8b949e"}

def get_ict_signals(df: pd.DataFrame, lookback: int = 5, tolerance: float = 0.005) -> Dict[str, Any]:
    df_i = detect_ict_signals(df, lookback, tolerance)
    if df_i.empty: return {"status": "Sem Dados", "signal": "Nenhum", "color": "#00ffff"}
    last = df_i.iloc[-1]
    if last['bull_fvg']: return {"status": "FVG de Alta", "signal": "COMPRA (OB)", "color": "#00ffff"}
    if last['bull_ob']: return {"status": "Order Block Touro", "signal": "COMPRA", "color": "#00ffff"}
    if last['bear_ob']: return {"status": "Order Block Urso", "signal": "VENDA", "color": "#ff00ff"}
    return {"status": "Buscando Liquidez", "signal": "Nenhum", "color": "#8b949e"}
