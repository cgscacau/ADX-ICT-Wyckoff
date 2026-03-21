import yfinance as yf
ticker = 'CMIG4.SA'
try:
    data = yf.download(ticker, period='1d', interval='1m')
    if not data.empty:
        last_price = data['Close'].iloc[-1].values[0] if hasattr(data['Close'].iloc[-1], 'values') else data['Close'].iloc[-1]
        print(f"Ticker: {ticker}")
        print(f"Latest Price: {last_price}")
    else:
        print("Empty data")
except Exception as e:
    print(f"Error: {e}")
