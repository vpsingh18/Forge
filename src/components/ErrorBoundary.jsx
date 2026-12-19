import { Component } from 'react'
import EmptyState from './ui/EmptyState'

// Error boundaries must be class components; React has no hook for componentDidCatch.
export default class ErrorBoundary extends Component {
    state = { error: null }

    static getDerivedStateFromError(error) {
        return { error }
    }

    componentDidCatch(error, info) {
        console.error('Page crashed:', error, info.componentStack)
    }

    render() {
        if (!this.state.error) return this.props.children
        return (
            <EmptyState
                title="Something went wrong"
                description="This page hit an unexpected error. Reload to try again, or go to another page."
                action={<button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Reload</button>}
                style={{ margin: '48px auto', maxWidth: 480 }}
            />
        )
    }
}
