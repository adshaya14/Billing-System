import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/theme.css';
import './styles/tokens.css';

class RootErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            background: '#F4F8F7',
            fontFamily: 'Inter, system-ui, sans-serif',
          }}
        >
          <div
            style={{
              maxWidth: 520,
              width: '100%',
              background: '#FFFFFF',
              border: '1px solid #DCE5E2',
              borderRadius: 12,
              padding: 24,
              boxShadow: '0 6px 20px rgba(16, 24, 32, 0.08)',
            }}
          >
            <h1 style={{ margin: '0 0 8px', fontSize: '1.25rem', color: '#C92A2A' }}>
              Kanaku POS failed to load
            </h1>
            <p style={{ margin: '0 0 12px', color: '#4E5D66', lineHeight: 1.5 }}>
              {this.state.error?.message || 'An unexpected error occurred while starting the app.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                minHeight: 42,
                padding: '0 16px',
                borderRadius: 8,
                border: 'none',
                background: '#0D7060',
                color: '#FFFFFF',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </React.StrictMode>
);
