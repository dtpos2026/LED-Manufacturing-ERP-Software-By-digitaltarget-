import { Component, type ReactNode } from 'react';
/** If a screen crashes, show a message and keep the menu working instead of a blank white window. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { err?: Error }> {
  state: { err?: Error } = {};
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return <div className="card p-8 max-w-xl mx-auto mt-10 text-center"><div className="text-lg font-bold mb-2">This screen could not be shown</div><p className="text-sm text-muted mb-4">{this.state.err.message}</p>
      <button className="btn btn-primary" onClick={() => { this.setState({ err: undefined }); location.hash = '#/'; location.reload(); }}>Back to Dashboard</button></div>;
  }
}
