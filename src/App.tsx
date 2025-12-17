import { useState } from 'react';
import { GalleryScene } from './GalleryScene';
import { artworks } from './artworkData';
import './App.css';

function App() {
  const [viewGallery, setViewGallery] = useState(false);

  const placedArtworks = [
    { artwork: artworks[0], position: [-0.4, 0, -1] as [number, number, number] },
    { artwork: artworks[1], position: [0.4, 0, -1] as [number, number, number] },
  ];

  if (viewGallery) {
    return <GalleryScene artworks={placedArtworks} />;
  }

  return (
    <div className="menu-container">
      <div className="header">
        <div className="emoji">🖼️</div>
        <h1 className="title">AR Gallery</h1>
        <p className="subtitle">Experience virtual art with glowing frames</p>
      </div>

      <button className="start-button" onClick={() => setViewGallery(true)}>
        🚀 Start AR Experience
      </button>

      <div className="artwork-list">
        <h3 className="list-title">Gallery Collection ({artworks.length} artworks):</h3>
        {artworks.map((artwork, index) => (
          <div key={artwork.id} className="artwork-item">
            <div className="artwork-number">{index + 1}</div>
            <div
              className="color-indicator"
              style={{ backgroundColor: artwork.glowColor }}
            />
            <div className="artwork-info">
              <div className="artwork-title">{artwork.title}</div>
              <div className="artwork-glow">Glow: {artwork.glowColor}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="footer">
        <p className="footer-text">💡 Move your mouse to explore the gallery</p>
      </div>
    </div>
  );
}

export default App;
