import { Component, type ReactNode } from 'react';

interface State {
  failed: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('[web] render error:', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="wrap section" role="alert">
        <span className="eyebrow">Legacy Leather House</span>
        <h1 className="display-2">This page could not be shown.</h1>
        <p className="lead">
          Something went wrong while drawing the page. Reload to try again, or message the atelier on
          WhatsApp and we will help directly.
        </p>
        <div className="row">
          <button type="button" className="btn btn--ink" onClick={() => window.location.reload()}>
            Reload the page
          </button>
          <a className="btn btn--outline" href="https://wa.me/923155573792">
            WhatsApp the atelier
          </a>
        </div>
      </main>
    );
  }
}