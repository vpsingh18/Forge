import './DataTable.css'

/**
 * Unified semantic data table with uniform cell padding, horizontal overflow, alignment, and empty states.
 */
export default function DataTable({
    columns = [],
    data = [],
    rowKey = (row, idx) => row.id ?? idx,
    onRowClick,
    rowStyle,
    stickyHeader = false,
    maxHeight,
    emptyText = 'No records found.',
    emptyState,
    className = '',
}) {
    if (!data || data.length === 0) {
        return emptyState ?? <div className="ui-table-empty">{emptyText}</div>
    }

    const wrapStyle = maxHeight ? { maxHeight, overflowY: 'auto' } : undefined

    return (
        <div className={`ui-table-wrap ${className}`.trim()} style={wrapStyle}>
            <table className={`ui-table ${stickyHeader ? 'ui-table--sticky' : ''}`.trim()}>
                <thead>
                    <tr>
                        {columns.map(col => (
                            <th
                                key={col.key}
                                className={`ui-table-align-${col.align || 'left'}`}
                                style={{ width: col.width, ...col.headerStyle }}
                            >
                                {col.label}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {data.map((row, idx) => {
                        const key = typeof rowKey === 'function' ? rowKey(row, idx) : row[rowKey]
                        return (
                            <tr
                                key={key}
                                className={onRowClick ? 'ui-table-row--clickable' : undefined}
                                style={rowStyle ? rowStyle(row, idx) : undefined}
                                onClick={onRowClick ? () => onRowClick(row, idx) : undefined}
                            >
                                {columns.map(col => (
                                    <td
                                        key={col.key}
                                        className={`ui-table-align-${col.align || 'left'}`}
                                        style={col.cellStyle}
                                        data-label={col.label}
                                    >
                                        {col.render ? col.render(row, idx) : row[col.key]}
                                    </td>
                                ))}
                            </tr>
                        )
                    })}
                </tbody>
            </table>
        </div>
    )
}
