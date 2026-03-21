import pandas as pd
import numpy as np
import indicators_engine as ie

def test_logic():
    print("Testing ADX/DMI Logic...")
    
    # Criar dados sintéticos
    data = {
        'High': [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29],
        'Low':  [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28],
        'Close': [9.5, 10.5, 11.5, 12.5, 13.5, 14.5, 15.5, 16.5, 17.5, 18.5, 19.5, 20.5, 21.5, 22.5, 23.5, 24.5, 25.5, 26.5, 27.5, 28.5]
    }
    df = pd.DataFrame(data)
    
    # Testar cálculo
    try:
        df_dmi = ie.calculate_dmi(df, di_period=5) # Janela curta para teste
        print("✅ calculation test passed (pandas_ta required).")
        
        # Testar sinais
        signals = ie.get_dmi_signals(df_dmi)
        print(f"Current Signals: {signals}")
        
    except Exception as e:
        print(f"❌ Error during test: {e}")

if __name__ == "__main__":
    test_logic()
