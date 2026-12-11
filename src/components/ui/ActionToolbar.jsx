import { Search } from 'lucide-react'
import './ActionToolbar.css'

/**
 * Reusable search + filter pills + right action controls toolbar.
 */
export default function ActionToolbar({
    searchValue,
    onSearchChange,
    searchPlaceholder = 'Search...',
    filters = [],
    activeFilter,
    onFilterChange,
    actions,
    wrapped = false,
    className = '',
    style,
}) {
    const content = (
        <div className={`ui-toolbar ${className}`.trim()} style={style}>
            {onSearchChange ? (
                <div className="ui-toolbar-search">
                    <Search size={15} className="ui-toolbar-search-icon" />
                    <input
                        type="text"
                        className="input ui-toolbar-search-input"
                        placeholder={searchPlaceholder}
                        value={searchValue}
                        onChange={e => onSearchChange(e.target.value)}
                    />
                </div>
            ) : null}

            {filters.length > 0 && onFilterChange ? (
                <div className="ui-toolbar-filters">
                    {filters.map(f => (
                        <button
                            key={f.value}
                            type="button"
                            className={`btn btn-sm ${activeFilter === f.value ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => onFilterChange(f.value)}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>
            ) : null}

            {actions ? <div className="ui-toolbar-actions">{actions}</div> : null}
        </div>
    )

    if (wrapped) {
        return <div className="card-flat">{content}</div>
    }

    return content
}
