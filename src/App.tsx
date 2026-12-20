import { useState } from 'react';
import { createInitialCharacterConfig } from './types/character';
import { PhotoStudio } from './components/PhotoStudio';
import { CharacterStage } from './components/CharacterStage';

export function App() {
  const [config, setConfig] = useState(createInitialCharacterConfig);
  const [screen, setScreen] = useState<'studio' | 'stage'>('studio');

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Top Navbar */}
      <header
        style={{
          borderBottom: '1px solid var(--border-subtle)',
          background: 'rgba(11, 13, 23, 0.78)',
          backdropFilter: 'blur(12px)',
          position: 'sticky',
          top: 0,
          zIndex: 20,
        }}
      >
        <div
          style={{
            maxWidth: 1120,
            margin: '0 auto',
            padding: '12px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: 'linear-gradient(135deg, #7c3aed, #ec4899)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: 18,
              }}
            >
              🗣️
            </div>
            <span
              className="font-display"
              style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}
            >
              Talking<span style={{ color: '#a855f7' }}>You</span>
            </span>
          </div>

          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            {screen === 'studio'
              ? '1. Capture Photos → 2. Talk & Play'
              : 'Live Character Stage'}
          </div>
        </div>
      </header>

      <main style={{ flex: 1 }}>
        {screen === 'studio' ? (
          <PhotoStudio
            config={config}
            onChange={setConfig}
            onLaunchCharacter={() => setScreen('stage')}
          />
        ) : (
          <CharacterStage
            config={config}
            onChange={setConfig}
            onBackToStudio={() => setScreen('studio')}
          />
        )}
      </main>
    </div>
  );
}

export default App;
