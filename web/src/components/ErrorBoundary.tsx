import { Component, type ReactNode } from 'react';

/** Catches a render error, so one broken view shows a message and a way out instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <section className="band dark gate">
        <div className="wrap">
          <h1>Something went wrong</h1>
          <p className="mut">Your data is safe on the server. Reloading usually fixes this.</p>
          <p className="mut" style={{ fontSize: 13 }}>{this.state.error.message}</p>
          <button className="pri" onClick={() => location.reload()}>Reload</button>
        </div>
      </section>
    );
  }
}
