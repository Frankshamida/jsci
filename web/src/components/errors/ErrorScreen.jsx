// The one layout every error screen uses: a small chip saying what kind of
// trouble it is, a plain-words headline, whatever the screen needs to say and
// offer, and the drawing beside it (above it, when the box is narrow).
// Styles: errorPages.css. No hooks, so a server component can use it too.

import './errorPages.css';

export function ErrorScreen({ chip, chipIcon, title, art, heading = 'h1', compact = false, titleId, children }) {
  const Heading = heading;
  return (
    <section className={`ep${compact ? ' ep-compact' : ''}`}>
      <div className="ep-grid">
        <div className="ep-text">
          {chip && (
            <span className="ep-chip">
              {chipIcon && <i className={`fas ${chipIcon}`} aria-hidden="true"></i>}
              {chip}
            </span>
          )}
          <Heading className="ep-title" id={titleId}>{title}</Heading>
          {children}
        </div>
        <div className="ep-art">{art}</div>
      </div>
    </section>
  );
}

export const Actions = ({ children }) => <div className="ep-actions">{children}</div>;

// A list of pages to go to: the name, the address, an arrow.
export function PageRows({ pages }) {
  return (
    <div className="ep-list">
      {pages.map((p) => (
        <a key={p.path} className="ep-row" href={p.path}>
          <span className="ep-row-name">{p.name}</span>
          <span className="ep-row-meta">{p.path.startsWith('/#') ? 'On the home page' : p.path}</span>
          <i className="fas fa-chevron-right ep-row-go" aria-hidden="true"></i>
        </a>
      ))}
    </div>
  );
}
