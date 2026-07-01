import { useState, useEffect, useCallback } from 'react';

const API_BASE = "http://localhost:8000";

// ─────────────────────────────────────────────
// Table Editor Modal
// ─────────────────────────────────────────────
function TableEditorModal({ alert, onClose }) {
  const [tableData, setTableData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // editedCells: { rowIndex: { colName: newValue } }
  const [editedCells, setEditedCells] = useState({});
  // activeCell: { rowIndex, colName }
  const [activeCell, setActiveCell] = useState(null);
  // rowStatus: { rowIndex: { type: 'ok'|'err', msg: string } }
  const [rowStatus, setRowStatus] = useState({});
  const [savingRow, setSavingRow] = useState(null);

  const tableName = alert.table_name;

  const fetchTableData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/admin/table/${tableName}/rows`);
      const data = await res.json();
      if (res.ok) {
        setTableData(data);
      } else {
        setError(data.detail || 'Failed to fetch table data.');
      }
    } catch {
      setError('Could not reach backend server.');
    } finally {
      setLoading(false);
    }
  }, [tableName]);

  useEffect(() => {
    fetchTableData();
  }, [fetchTableData]);

  // Close on Escape key
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const pkColumn = tableData?.primary_key_columns?.[0] ?? 'id';

  const handleCellClick = (rowIndex, colName, currentVal) => {
    if (colName === pkColumn) return; // don't allow editing PK
    setActiveCell({ rowIndex, colName });
    setEditedCells(prev => {
      const row = prev[rowIndex] || {};
      // only set if not already edited
      if (!(colName in row)) {
        return { ...prev, [rowIndex]: { ...row, [colName]: String(currentVal ?? '') } };
      }
      return prev;
    });
  };

  const handleCellChange = (rowIndex, colName, value) => {
    setEditedCells(prev => ({
      ...prev,
      [rowIndex]: { ...(prev[rowIndex] || {}), [colName]: value }
    }));
  };

  const handleCellBlur = () => {
    setActiveCell(null);
  };

  const hasRowEdits = (rowIndex) => {
    return editedCells[rowIndex] && Object.keys(editedCells[rowIndex]).length > 0;
  };

  const handleSaveRow = async (rowIndex) => {
    const row = tableData.rows[rowIndex];
    const edits = editedCells[rowIndex];
    if (!edits || Object.keys(edits).length === 0) return;

    const pkValue = row[pkColumn];
    setSavingRow(rowIndex);
    setRowStatus(prev => ({ ...prev, [rowIndex]: null }));

    try {
      // Save each edited column
      for (const [colName, newValue] of Object.entries(edits)) {
        let parsedVal = newValue;
        if (!isNaN(newValue) && String(newValue).trim() !== '') {
          parsedVal = parseFloat(newValue);
        }
        const res = await fetch(`${API_BASE}/admin/table/${tableName}/row`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            primary_key_column: pkColumn,
            primary_key_value: isNaN(pkValue) ? pkValue : parseFloat(pkValue),
            column_name: colName,
            new_value: parsedVal
          })
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.detail || 'Update failed');
        }
      }
      setRowStatus(prev => ({ ...prev, [rowIndex]: { type: 'ok', msg: 'Saved ✓' } }));
      setEditedCells(prev => { const next = { ...prev }; delete next[rowIndex]; return next; });
      // Refresh table data
      await fetchTableData();
    } catch (err) {
      setRowStatus(prev => ({ ...prev, [rowIndex]: { type: 'err', msg: err.message } }));
    } finally {
      setSavingRow(null);
    }
  };

  const getCellValue = (rowIndex, colName, originalVal) => {
    return editedCells[rowIndex]?.[colName] ?? String(originalVal ?? '');
  };

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-container">
        {/* Modal Header */}
        <div className="modal-header">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', flexWrap: 'wrap' }}>
              <span style={{
                fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em',
                textTransform: 'uppercase', color: 'var(--accent-red)',
                background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.25)',
                borderRadius: '20px', padding: '0.2rem 0.6rem'
              }}>⚠ Alert Triggered</span>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                Inspecting Table:{' '}
                <code style={{
                  background: 'rgba(139,92,246,0.12)', border: '1px solid rgba(139,92,246,0.25)',
                  borderRadius: '6px', padding: '0.15rem 0.5rem', color: '#C084FC', fontSize: '1rem'
                }}>{tableName}</code>
              </h2>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
              {alert.message}
            </p>
            <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
              {[
                { label: 'Metric', value: alert.metric_name },
                { label: 'Rule', value: alert.rule_type + (alert.threshold_value != null ? ` ${alert.threshold_value}` : '') },
                { label: 'Trigger Value', value: alert.trigger_value },
                { label: 'Rows (max 500)', value: tableData ? tableData.total_rows : '…' }
              ].map(({ label, value }) => (
                <div key={label}>
                  <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</span>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#E2E8F0' }}>{value}</div>
                </div>
              ))}
            </div>
          </div>
          <button className="modal-close-btn" onClick={onClose} title="Close (Esc)">✕</button>
        </div>

        {/* Modal Body */}
        <div className="modal-body">
          {/* Legend */}
          <div style={{ display: 'flex', gap: '1.5rem', marginBottom: '1rem', flexWrap: 'wrap', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            <span>💡 Click any editable cell to modify its value. Then click <strong>Save Row</strong>.</span>
            <span style={{ color: '#FBBF24' }}>■ Yellow = primary key (read-only)</span>
          </div>

          {loading && (
            <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
              <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>⏳</div>
              <p>Loading table data…</p>
            </div>
          )}

          {error && (
            <div style={{
              padding: '1rem 1.2rem', background: 'rgba(239,68,68,0.08)',
              border: '1px solid rgba(239,68,68,0.25)', borderRadius: '8px',
              color: 'var(--accent-red)', fontSize: '0.85rem'
            }}>⚠ {error}</div>
          )}

          {tableData && !loading && (
            <>
              {tableData.rows.length === 0 ? (
                <div className="admin-empty">
                  <div className="admin-empty-icon">📭</div>
                  <p>No rows found in this table.</p>
                </div>
              ) : (
                <div className="data-grid-wrapper">
                  <table className="data-grid">
                    <thead>
                      <tr>
                        {tableData.columns.map(col => (
                          <th key={col.column_name}>
                            {col.column_name}
                            {col.column_name === pkColumn && (
                              <span style={{ marginLeft: '0.3rem', opacity: 0.7 }}>🔑</span>
                            )}
                          </th>
                        ))}
                        <th style={{ minWidth: '120px' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tableData.rows.map((row, rowIndex) => {
                        const isEditing = hasRowEdits(rowIndex);
                        const status = rowStatus[rowIndex];
                        return (
                          <tr key={rowIndex} className={isEditing ? 'row-editing' : ''}>
                            {tableData.columns.map(col => {
                              const colName = col.column_name;
                              const isPk = colName === pkColumn;
                              const isActive = activeCell?.rowIndex === rowIndex && activeCell?.colName === colName;
                              const originalVal = row[colName];

                              return (
                                <td key={colName}>
                                  {isPk ? (
                                    <span className="cell-pk">{String(originalVal ?? '')}</span>
                                  ) : isActive ? (
                                    <input
                                      className="cell-input"
                                      autoFocus
                                      value={getCellValue(rowIndex, colName, originalVal)}
                                      onChange={e => handleCellChange(rowIndex, colName, e.target.value)}
                                      onBlur={handleCellBlur}
                                      onKeyDown={e => { if (e.key === 'Enter') handleCellBlur(); }}
                                    />
                                  ) : (
                                    <span
                                      className="cell-display"
                                      title="Click to edit"
                                      onClick={() => handleCellClick(rowIndex, colName, getCellValue(rowIndex, colName, originalVal))}
                                    >
                                      {editedCells[rowIndex]?.[colName] !== undefined
                                        ? <span style={{ color: '#A78BFA' }}>{editedCells[rowIndex][colName]}</span>
                                        : String(originalVal ?? <span style={{ opacity: 0.3 }}>null</span>)}
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                            <td style={{ minWidth: '120px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                                {isEditing && (
                                  <button
                                    className="save-row-btn"
                                    disabled={savingRow === rowIndex}
                                    onClick={() => handleSaveRow(rowIndex)}
                                  >
                                    {savingRow === rowIndex ? '…' : '💾 Save Row'}
                                  </button>
                                )}
                                {status && (
                                  <span className={status.type === 'ok' ? 'row-status-ok' : 'row-status-err'}>
                                    {status.msg}
                                  </span>
                                )}
                                {!isEditing && !status && (
                                  <span style={{ color: 'rgba(255,255,255,0.15)', fontSize: '0.72rem' }}>—</span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// Admin Panel View
// ─────────────────────────────────────────────
function AdminPanel({ connectedDb }) {
  const [tables, setTables] = useState([]);
  const [selectedTable, setSelectedTable] = useState("");
  const [tableData, setTableData] = useState(null);
  const [loadingTable, setLoadingTable] = useState(false);
  const [tableError, setTableError] = useState("");
  
  // Table creation state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTableName, setNewTableName] = useState("");
  const [newColumns, setNewColumns] = useState([
    { column_name: "id", data_type: "SERIAL", is_primary_key: true, is_nullable: false }
  ]);

  // Insert row state
  const [newRowData, setNewRowData] = useState({});
  const [showAddRowForm, setShowAddRowForm] = useState(false);

  // Spreadsheet edit states
  const [editedCells, setEditedCells] = useState({});
  const [activeCell, setActiveCell] = useState(null);
  const [rowStatus, setRowStatus] = useState({});
  const [savingRow, setSavingRow] = useState(null);

  // User notifications
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");

  const fetchTables = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/tables`);
      if (res.ok) {
        const data = await res.json();
        setTables(data.tables || []);
      }
    } catch (err) {
      console.error("Error fetching tables:", err);
    }
  }, []);

  const fetchTableData = useCallback(async (tableName) => {
    setLoadingTable(true);
    setTableError('');
    setEditedCells({});
    setRowStatus({});
    setNewRowData({});
    try {
      const res = await fetch(`${API_BASE}/admin/table/${tableName}/rows`);
      const data = await res.json();
      if (res.ok) {
        setTableData(data);
      } else {
        setTableError(data.detail || 'Failed to fetch table data.');
      }
    } catch {
      setTableError('Could not reach backend server.');
    } finally {
      setLoadingTable(false);
    }
  }, []);

  useEffect(() => {
    if (connectedDb) {
      fetchTables();
    }
  }, [connectedDb, fetchTables]);

  useEffect(() => {
    if (selectedTable) {
      fetchTableData(selectedTable);
      setShowCreateForm(false);
    } else {
      setTableData(null);
    }
  }, [selectedTable, fetchTableData]);

  // Cell editing logic
  const pkColumn = tableData?.primary_key_columns?.[0] ?? 'id';

  const handleCellClick = (rowIndex, colName, currentVal) => {
    if (colName === pkColumn) return; // read-only PK
    setActiveCell({ rowIndex, colName });
    setEditedCells(prev => {
      const row = prev[rowIndex] || {};
      if (!(colName in row)) {
        return { ...prev, [rowIndex]: { ...row, [colName]: String(currentVal ?? '') } };
      }
      return prev;
    });
  };

  const handleCellChange = (rowIndex, colName, value) => {
    setEditedCells(prev => ({
      ...prev,
      [rowIndex]: { ...(prev[rowIndex] || {}), [colName]: value }
    }));
  };

  const handleCellBlur = () => {
    setActiveCell(null);
  };

  const hasRowEdits = (rowIndex) => {
    return editedCells[rowIndex] && Object.keys(editedCells[rowIndex]).length > 0;
  };

  const handleSaveRow = async (rowIndex) => {
    const row = tableData.rows[rowIndex];
    const edits = editedCells[rowIndex];
    if (!edits || Object.keys(edits).length === 0) return;

    const pkValue = row[pkColumn];
    setSavingRow(rowIndex);
    setRowStatus(prev => ({ ...prev, [rowIndex]: null }));
    setActionMessage("");
    setActionError("");

    try {
      for (const [colName, newValue] of Object.entries(edits)) {
        let parsedVal = newValue;
        if (!isNaN(newValue) && String(newValue).trim() !== '') {
          parsedVal = parseFloat(newValue);
        }
        const res = await fetch(`${API_BASE}/admin/table/${selectedTable}/row`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            primary_key_column: pkColumn,
            primary_key_value: isNaN(pkValue) ? pkValue : parseFloat(pkValue),
            column_name: colName,
            new_value: parsedVal
          })
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.detail || 'Update failed');
        }
      }
      setRowStatus(prev => ({ ...prev, [rowIndex]: { type: 'ok', msg: 'Saved ✓' } }));
      setEditedCells(prev => { const next = { ...prev }; delete next[rowIndex]; return next; });
      await fetchTableData(selectedTable);
    } catch (err) {
      setRowStatus(prev => ({ ...prev, [rowIndex]: { type: 'err', msg: err.message } }));
      setActionError(`Row edit failed: ${err.message}`);
    } finally {
      setSavingRow(null);
    }
  };

  // Row creation logic
  const handleAddRow = async (e) => {
    e.preventDefault();
    setActionMessage("");
    setActionError("");
    try {
      const res = await fetch(`${API_BASE}/admin/table/${selectedTable}/row`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          row_data: newRowData
        })
      });
      const data = await res.json();
      if (res.ok) {
        setActionMessage(data.message || "Row added successfully.");
        setNewRowData({});
        setShowAddRowForm(false);
        fetchTableData(selectedTable);
      } else {
        setActionError(data.detail || "Failed to add row.");
      }
    } catch (err) {
      setActionError("Network error. Failed to add row.");
    }
  };

  // Row deletion logic
  const handleDeleteRow = async (rowIndex) => {
    if (!window.confirm("Are you sure you want to delete this row?")) {
      return;
    }
    setActionMessage("");
    setActionError("");
    const row = tableData.rows[rowIndex];
    const pkValue = row[pkColumn];
    
    try {
      const res = await fetch(`${API_BASE}/admin/table/${selectedTable}/row`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          primary_key_column: pkColumn,
          primary_key_value: isNaN(pkValue) ? pkValue : parseFloat(pkValue)
        })
      });
      const data = await res.json();
      if (res.ok) {
        setActionMessage(data.message || "Row deleted successfully.");
        fetchTableData(selectedTable);
      } else {
        setActionError(data.detail || "Failed to delete row.");
      }
    } catch (err) {
      setActionError("Network error. Failed to delete row.");
    }
  };

  // Table creation form logic
  const handleAddColumnDef = () => {
    setNewColumns(prev => [
      ...prev,
      { column_name: "", data_type: "VARCHAR(255)", is_primary_key: false, is_nullable: true }
    ]);
  };

  const handleRemoveColumnDef = (index) => {
    setNewColumns(prev => prev.filter((_, i) => i !== index));
  };

  const handleColumnDefChange = (index, field, value) => {
    setNewColumns(prev => prev.map((col, i) => {
      if (i === index) {
        let updated = { ...col, [field]: value };
        if (field === 'is_primary_key' && value === true) {
          updated.is_nullable = false;
        }
        return updated;
      }
      return col;
    }));
  };

  const handleCreateTable = async (e) => {
    e.preventDefault();
    setActionMessage("");
    setActionError("");
    
    if (!newTableName.trim()) {
      setActionError("Table name is required.");
      return;
    }
    
    const columnsPayload = newColumns.map(col => ({
      column_name: col.column_name.trim(),
      data_type: col.data_type,
      is_primary_key: col.is_primary_key,
      is_nullable: col.is_nullable
    }));
    
    if (columnsPayload.some(c => !c.column_name)) {
      setActionError("All columns must have a name.");
      return;
    }
    
    try {
      const res = await fetch(`${API_BASE}/admin/table`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          table_name: newTableName.trim(),
          columns: columnsPayload
        })
      });
      const data = await res.json();
      if (res.ok) {
        setActionMessage(data.message || "Table created successfully.");
        const createdName = newTableName.trim();
        setNewTableName("");
        setNewColumns([{ column_name: "id", data_type: "SERIAL", is_primary_key: true, is_nullable: false }]);
        await fetchTables();
        setShowCreateForm(false);
        setSelectedTable(createdName);
      } else {
        setActionError(data.detail || "Failed to create table.");
      }
    } catch (err) {
      setActionError("Network error. Failed to create table.");
    }
  };

  const handleDeleteTable = async (tableName) => {
    if (!window.confirm(`⚠️ WARNING: Are you sure you want to delete the table "${tableName}"? This will permanently drop the table and delete all its data.`)) {
      return;
    }
    setActionMessage("");
    setActionError("");
    try {
      const res = await fetch(`${API_BASE}/admin/table/${tableName}`, {
        method: "DELETE"
      });
      const data = await res.json();
      if (res.ok) {
        setActionMessage(data.message || `Table "${tableName}" deleted successfully.`);
        setSelectedTable("");
        await fetchTables();
      } else {
        setActionError(data.detail || `Failed to delete table "${tableName}".`);
      }
    } catch (err) {
      setActionError("Network error. Failed to delete table.");
    }
  };

  if (!connectedDb) {
    return (
      <div className="admin-empty">
        <div className="admin-empty-icon">🔌</div>
        <p style={{ fontWeight: 600, fontSize: '1rem' }}>No database connected</p>
        <p style={{ fontSize: '0.85rem' }}>Connect a PostgreSQL database from the Dashboard to manage tables.</p>
      </div>
    );
  }

  return (
    <div>
      {/* Admin Panel Header */}
      <div style={{ marginBottom: '1.8rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{
            fontSize: '1.5rem', fontWeight: 800,
            background: 'linear-gradient(to right, #A78BFA, #EC4899)',
            WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
            marginBottom: '0.4rem'
          }}>
            🛡️ Admin Panel
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            Manage database schemas. Create and drop tables, edit cell data, or add/delete rows.
          </p>
        </div>
      </div>

      {/* Main Workspace Layout */}
      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: '1.5rem', alignItems: 'start' }}>
        
        {/* SIDEBAR: Table List */}
        <div className="glass-panel" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <button 
            className="btn-primary" 
            style={{ width: '100%', padding: '0.6rem 1rem', fontSize: '0.82rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
            onClick={() => {
              setShowCreateForm(true);
              setSelectedTable("");
            }}
          >
            ➕ Create New Table
          </button>
          
          <div>
            <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Database Tables ({tables.length})
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.5rem', maxHeight: '400px', overflowY: 'auto' }}>
              {tables.map(t => (
                <button
                  key={t}
                  onClick={() => setSelectedTable(t)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '0.55rem 0.8rem',
                    borderRadius: '6px',
                    fontSize: '0.82rem',
                    fontWeight: selectedTable === t ? '700' : '500',
                    background: selectedTable === t ? 'rgba(139, 92, 246, 0.2)' : 'transparent',
                    border: selectedTable === t ? '1px solid rgba(139, 92, 246, 0.4)' : '1px solid transparent',
                    color: selectedTable === t ? '#C084FC' : '#CBD5E1',
                    transition: 'all 0.2s',
                    cursor: 'pointer'
                  }}
                  onMouseEnter={(e) => {
                    if (selectedTable !== t) {
                      e.target.style.background = 'rgba(255, 255, 255, 0.03)';
                      e.target.style.borderColor = 'rgba(255, 255, 255, 0.05)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (selectedTable !== t) {
                      e.target.style.background = 'transparent';
                      e.target.style.borderColor = 'transparent';
                    }
                  }}
                >
                  📄 {t}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* MAIN WORKSPACE AREA */}
        <div style={{ minWidth: 0 }}>
          {/* Notifications */}
          {actionMessage && (
            <div className="glass-panel" style={{ padding: '0.8rem 1.2rem', marginBottom: '1rem', borderLeft: '4px solid var(--accent-green)', background: 'rgba(16, 185, 129, 0.08)', fontSize: '0.85rem', color: 'var(--accent-green)' }}>
              ✓ {actionMessage}
            </div>
          )}
          {actionError && (
            <div className="glass-panel" style={{ padding: '0.8rem 1.2rem', marginBottom: '1rem', borderLeft: '4px solid var(--accent-red)', background: 'rgba(239, 68, 68, 0.08)', fontSize: '0.85rem', color: 'var(--accent-red)' }}>
              ⚠ {actionError}
            </div>
          )}

          {/* Form: Create Table */}
          {showCreateForm && (
            <div className="glass-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '0.8rem' }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>➕ Create New Database Table</h3>
                <button 
                  onClick={() => setShowCreateForm(false)} 
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1rem' }}
                >✕</button>
              </div>

              <form onSubmit={handleCreateTable} style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
                <div>
                  <label>Table Name</label>
                  <input 
                    type="text" 
                    value={newTableName} 
                    onChange={e => setNewTableName(e.target.value)} 
                    placeholder="e.g. products_catalog" 
                    required 
                    style={{ maxWidth: '400px' }}
                  />
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                    <label style={{ margin: 0 }}>Columns Definition</label>
                    <button 
                      type="button" 
                      onClick={handleAddColumnDef}
                      style={{ padding: '0.35rem 0.8rem', fontSize: '0.75rem', borderRadius: '6px' }}
                      className="btn-secondary"
                    >
                      ➕ Add Column
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    {newColumns.map((col, index) => (
                      <div key={index} style={{ display: 'flex', gap: '0.8rem', alignItems: 'center', flexWrap: 'wrap', background: 'rgba(255, 255, 255, 0.02)', padding: '0.8rem', borderRadius: '6px', border: '1px solid rgba(255, 255, 255, 0.04)' }}>
                        <div style={{ flex: 2, minWidth: '150px' }}>
                          <input 
                            type="text" 
                            placeholder="Column Name" 
                            value={col.column_name} 
                            onChange={e => handleColumnDefChange(index, "column_name", e.target.value)}
                            required
                          />
                        </div>
                        <div style={{ flex: 1.5, minWidth: '120px' }}>
                          <select 
                            value={col.data_type} 
                            onChange={e => handleColumnDefChange(index, "data_type", e.target.value)}
                          >
                            <option value="SERIAL">SERIAL (PK Auto-inc)</option>
                            <option value="INTEGER">INTEGER</option>
                            <option value="BIGINT">BIGINT</option>
                            <option value="VARCHAR(255)">VARCHAR(255)</option>
                            <option value="TEXT">TEXT</option>
                            <option value="FLOAT">FLOAT</option>
                            <option value="BOOLEAN">BOOLEAN</option>
                            <option value="TIMESTAMP">TIMESTAMP</option>
                          </select>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <input 
                            type="checkbox" 
                            id={`pk-${index}`}
                            checked={col.is_primary_key} 
                            onChange={e => handleColumnDefChange(index, "is_primary_key", e.target.checked)}
                            style={{ width: 'auto', cursor: 'pointer' }}
                          />
                          <label htmlFor={`pk-${index}`} style={{ margin: 0, fontSize: '0.75rem', cursor: 'pointer' }}>PK</label>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <input 
                            type="checkbox" 
                            id={`null-${index}`}
                            checked={col.is_nullable} 
                            disabled={col.is_primary_key}
                            onChange={e => handleColumnDefChange(index, "is_nullable", e.target.checked)}
                            style={{ width: 'auto', cursor: 'pointer' }}
                          />
                          <label htmlFor={`null-${index}`} style={{ margin: 0, fontSize: '0.75rem', cursor: 'pointer' }}>Nullable</label>
                        </div>
                        
                        {newColumns.length > 1 && (
                          <button 
                            type="button" 
                            onClick={() => handleRemoveColumnDef(index)}
                            style={{ padding: '0.4rem 0.6rem', background: 'rgba(239, 68, 68, 0.15)', color: 'var(--accent-red)', borderRadius: '6px' }}
                            title="Remove column"
                          >
                            🗑️
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.8rem', marginTop: '0.5rem' }}>
                  <button className="btn-primary" type="submit">Create Table Schema</button>
                  <button className="btn-secondary" type="button" onClick={() => setShowCreateForm(false)}>Cancel</button>
                </div>
              </form>
            </div>
          )}

          {/* Display selected table data & schema */}
          {selectedTable && !showCreateForm && (
            <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
              
              {/* Table header operations */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '0.8rem', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#C084FC', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    📋 Table: <code>{selectedTable}</code>
                  </h3>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Rows: {tableData ? tableData.total_rows : '…'} | Primary Key: <code>{pkColumn}</code>
                  </span>
                </div>
                
                <div style={{ display: 'flex', gap: '0.6rem' }}>
                  <button 
                    className="btn-secondary"
                    style={{ padding: '0.45rem 1rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                    onClick={() => setShowAddRowForm(!showAddRowForm)}
                  >
                    {showAddRowForm ? "✕ Cancel Row" : "➕ Add Row"}
                  </button>
                  <button 
                    className="btn-danger"
                    style={{ padding: '0.45rem 1rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                    onClick={() => handleDeleteTable(selectedTable)}
                  >
                    🗑️ Drop Table
                  </button>
                </div>
              </div>

              {/* Form: Add New Row */}
              {showAddRowForm && tableData && (
                <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '8px', padding: '1rem', marginBottom: '0.5rem' }}>
                  <h4 style={{ fontSize: '0.88rem', fontWeight: 700, marginBottom: '0.8rem', color: '#E2E8F0' }}>➕ Insert New Row</h4>
                  <form onSubmit={handleAddRow} style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '0.8rem' }}>
                      {tableData.columns.map(col => {
                        const colName = col.column_name;
                        const isPk = colName === pkColumn;
                        const isSerial = col.data_type.toUpperCase().includes('SERIAL');
                        
                        return (
                          <div key={colName}>
                            <label style={{ fontSize: '0.72rem' }}>
                              {colName} 
                              <span style={{ color: 'var(--text-muted)', fontSize: '0.65rem', textTransform: 'lowercase', marginLeft: '0.2rem' }}>
                                ({col.data_type})
                              </span>
                              {isPk && " 🔑"}
                            </label>
                            <input
                              type="text"
                              value={newRowData[colName] ?? ''}
                              onChange={e => setNewRowData({ ...newRowData, [colName]: e.target.value })}
                              placeholder={isSerial ? "Auto-generated" : `Enter ${colName}...`}
                              disabled={isSerial}
                            />
                          </div>
                        );
                      })}
                    </div>
                    <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.4rem' }}>
                      <button className="btn-primary" type="submit" style={{ padding: '0.4rem 1rem', fontSize: '0.8rem' }}>Insert Row</button>
                      <button className="btn-secondary" type="button" style={{ padding: '0.4rem 1rem', fontSize: '0.8rem' }} onClick={() => { setShowAddRowForm(false); setNewRowData({}); }}>Cancel</button>
                    </div>
                  </form>
                </div>
              )}

              {/* Data Grid Table */}
              {loadingTable ? (
                <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>⏳</div>
                  <p>Loading table data…</p>
                </div>
              ) : tableError ? (
                <div style={{ padding: '1rem', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: '8px', color: 'var(--accent-red)', fontSize: '0.85rem' }}>
                  ⚠ {tableError}
                </div>
              ) : tableData && (
                <>
                  {tableData.rows.length === 0 ? (
                    <div className="admin-empty" style={{ padding: '3rem 1rem' }}>
                      <div className="admin-empty-icon">📭</div>
                      <p>No rows found in this table.</p>
                      <button className="btn-primary" onClick={() => setShowAddRowForm(true)} style={{ padding: '0.45rem 1rem', fontSize: '0.8rem' }}>Add First Row</button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        💡 Click any cell to edit its value. Save the row or click the trash can to delete.
                      </div>
                      <div className="data-grid-wrapper">
                        <table className="data-grid">
                          <thead>
                            <tr>
                              {tableData.columns.map(col => (
                                <th key={col.column_name}>
                                  {col.column_name}
                                  {col.column_name === pkColumn && " 🔑"}
                                </th>
                              ))}
                              <th style={{ minWidth: '120px' }}>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {tableData.rows.map((row, rowIndex) => {
                              const isEditing = hasRowEdits(rowIndex);
                              const status = rowStatus[rowIndex];
                              return (
                                <tr key={rowIndex} className={isEditing ? 'row-editing' : ''}>
                                  {tableData.columns.map(col => {
                                    const colName = col.column_name;
                                    const isPk = colName === pkColumn;
                                    const isActive = activeCell?.rowIndex === rowIndex && activeCell?.colName === colName;
                                    const originalVal = row[colName];

                                    return (
                                      <td key={colName}>
                                        {isPk ? (
                                          <span className="cell-pk">{String(originalVal ?? '')}</span>
                                        ) : isActive ? (
                                          <input
                                            className="cell-input"
                                            autoFocus
                                            value={editedCells[rowIndex]?.[colName] ?? String(originalVal ?? '')}
                                            onChange={e => handleCellChange(rowIndex, colName, e.target.value)}
                                            onBlur={handleCellBlur}
                                            onKeyDown={e => { if (e.key === 'Enter') handleCellBlur(); }}
                                          />
                                        ) : (
                                          <span
                                            className="cell-display"
                                            title="Click to edit"
                                            onClick={() => handleCellClick(rowIndex, colName, editedCells[rowIndex]?.[colName] ?? originalVal)}
                                          >
                                            {editedCells[rowIndex]?.[colName] !== undefined
                                              ? <span style={{ color: '#A78BFA' }}>{editedCells[rowIndex][colName]}</span>
                                              : String(originalVal ?? <span style={{ opacity: 0.3 }}>null</span>)}
                                          </span>
                                        )}
                                      </td>
                                    );
                                  })}
                                  <td style={{ minWidth: '120px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                      {isEditing ? (
                                        <button
                                          className="save-row-btn"
                                          disabled={savingRow === rowIndex}
                                          onClick={() => handleSaveRow(rowIndex)}
                                          style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem' }}
                                        >
                                          {savingRow === rowIndex ? '…' : '💾 Save'}
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteRow(rowIndex)}
                                          style={{ background: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-red)', padding: '0.2rem 0.4rem', borderRadius: '4px', fontSize: '0.72rem' }}
                                          title="Delete row"
                                        >
                                          🗑️
                                        </button>
                                      )}
                                      
                                      {status && (
                                        <span className={status.type === 'ok' ? 'row-status-ok' : 'row-status-err'} style={{ fontSize: '0.68rem' }}>
                                          {status.msg}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Default view if nothing selected */}
          {!selectedTable && !showCreateForm && (
            <div className="glass-panel admin-empty" style={{ padding: '5rem 2rem' }}>
              <div className="admin-empty-icon">💾</div>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#E2E8F0' }}>Schema Workspace</h3>
              <p style={{ fontSize: '0.85rem', maxWidth: '400px', lineHeight: '1.5' }}>
                Select a database table from the sidebar to inspect/edit/delete its records, or click <strong>Create New Table</strong> to add a new schema table.
              </p>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// Main App Component
// ─────────────────────────────────────────────
function App() {
  // Active tab: 'dashboard' | 'admin'
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedAlert, setSelectedAlert] = useState(null);

  // DB Connection Details
  const [dbConfig, setDbConfig] = useState({
    host: "",
    port: "",
    database: "",
    username: "",
    password: ""
  });
  const [connectedDb, setConnectedDb] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState("");

  // Tables & Columns
  const [tables, setTables] = useState([]);
  const [selectedTable, setSelectedTable] = useState("");
  const [columns, setColumns] = useState([]);
  const [selectedColumn, setSelectedColumn] = useState("");

  // Metric Creation
  const [metricName, setMetricName] = useState("");
  const [operation, setOperation] = useState("COUNT");
  const [condition, setCondition] = useState("");
  const [metricCreateError, setMetricCreateError] = useState("");

  // Rule Creation
  const [ruleMetricId, setRuleMetricId] = useState("");
  const [ruleType, setRuleType] = useState("ABOVE");
  const [thresholdValue, setThresholdValue] = useState("");
  const [ruleCreateError, setRuleCreateError] = useState("");

  // Dashboard Data
  const [metricsList, setMetricsList] = useState([]);
  const [activeAlerts, setActiveAlerts] = useState([]);

  // Test Panel
  const [testUpdate, setTestUpdate] = useState({
    tableName: "",
    primaryKeyColumn: "id",
    primaryKeyValue: "",
    columnName: "",
    newValue: ""
  });
  const [testUpdateStatus, setTestUpdateStatus] = useState("");
  const [testColumns, setTestColumns] = useState([]);

  // Load Dashboard and check connection periodically
  useEffect(() => {
    fetchDashboard();
    const interval = setInterval(() => {
      fetchDashboard();
    }, 3000);
    return () => clearInterval(interval);
  }, [connectedDb]);

  // If connected, fetch tables
  useEffect(() => {
    if (connectedDb) {
      fetchTables();
    }
  }, [connectedDb]);

  // If table selection changes, fetch columns
  useEffect(() => {
    if (selectedTable) {
      fetchColumns(selectedTable, setColumns);
    } else {
      setColumns([]);
    }
  }, [selectedTable]);

  // If test panel table selection changes, fetch columns
  useEffect(() => {
    if (testUpdate.tableName) {
      fetchColumns(testUpdate.tableName, setTestColumns);
    } else {
      setTestColumns([]);
    }
  }, [testUpdate.tableName]);

  const handleConnect = async (e) => {
    e.preventDefault();
    setConnecting(true);
    setConnectionError("");
    try {
      const payload = {
        ...dbConfig,
        port: parseInt(dbConfig.port, 10) || 5432
      };
      const res = await fetch(`${API_BASE}/connect-db`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setConnectedDb(data.database);
      } else {
        setConnectionError(data.detail || "Failed to connect to database");
      }
    } catch {
      setConnectionError("Failed to reach FastAPI backend server.");
    } finally {
      setConnecting(false);
    }
  };

  const fetchTables = async () => {
    try {
      const res = await fetch(`${API_BASE}/tables`);
      if (res.ok) {
        const data = await res.json();
        setTables(data.tables);
      }
    } catch (err) {
      console.error("Error fetching tables:", err);
    }
  };

  const fetchColumns = async (tableName, setColState) => {
    try {
      const res = await fetch(`${API_BASE}/tables/${tableName}/columns`);
      if (res.ok) {
        const data = await res.json();
        setColState(data.columns);
      }
    } catch (err) {
      console.error("Error fetching columns:", err);
    }
  };

  const fetchDashboard = async () => {
    try {
      const res = await fetch(`${API_BASE}/dashboard`);
      if (res.ok) {
        const data = await res.json();
        setMetricsList(data.metrics || []);
        setActiveAlerts(data.active_alerts || []);
        setConnectedDb(data.connected_db || "");
      }
    } catch (err) {
      console.error("Error fetching dashboard data:", err);
    }
  };

  const handleCreateMetric = async (e) => {
    e.preventDefault();
    setMetricCreateError("");
    if (!metricName || !selectedTable) {
      setMetricCreateError("Name and Table are required.");
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/metrics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: metricName,
          table_name: selectedTable,
          column_name: selectedColumn || null,
          operation: operation,
          condition: condition || null
        })
      });
      if (res.ok) {
        setMetricName("");
        setSelectedTable("");
        setSelectedColumn("");
        setCondition("");
        fetchDashboard();
      } else {
        const errData = await res.json();
        setMetricCreateError(errData.detail || "Failed to create metric.");
      }
    } catch {
      setMetricCreateError("Error creating metric.");
    }
  };

  const handleCreateRule = async (e) => {
    e.preventDefault();
    setRuleCreateError("");
    if (!ruleMetricId) {
      setRuleCreateError("Please select a metric first.");
      return;
    }
    const threshold = ruleType !== "CHANGED" ? parseFloat(thresholdValue) : null;
    if (ruleType !== "CHANGED" && isNaN(threshold)) {
      setRuleCreateError("Threshold must be a number.");
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/metrics/${ruleMetricId}/rules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rule_type: ruleType,
          threshold_value: threshold
        })
      });
      if (res.ok) {
        setThresholdValue("");
        setRuleMetricId("");
        fetchDashboard();
      } else {
        const errData = await res.json();
        setRuleCreateError(errData.detail || "Failed to create alert rule.");
      }
    } catch {
      setRuleCreateError("Error creating alert rule.");
    }
  };

  const handleClearAlert = async (alertId) => {
    try {
      const res = await fetch(`${API_BASE}/alerts/${alertId}/clear`, {
        method: "POST"
      });
      if (res.ok) {
        fetchDashboard();
      }
    } catch (err) {
      console.error("Error clearing alert:", err);
    }
  };

  const handleTestUpdate = async (e) => {
    e.preventDefault();
    setTestUpdateStatus("");
    const { tableName, primaryKeyColumn, primaryKeyValue, columnName, newValue } = testUpdate;
    if (!tableName || !columnName || !primaryKeyValue || !newValue) {
      setTestUpdateStatus("All fields are required.");
      return;
    }

    let parsedVal = newValue;
    if (!isNaN(newValue) && newValue.trim() !== "") {
      parsedVal = parseFloat(newValue);
    }

    try {
      const res = await fetch(`${API_BASE}/test-db/update`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          table_name: tableName,
          primary_key_column: primaryKeyColumn,
          primary_key_value: isNaN(primaryKeyValue) ? primaryKeyValue : parseInt(primaryKeyValue),
          column_name: columnName,
          new_value: parsedVal
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTestUpdateStatus("Success: " + data.message);
        setTestUpdate(prev => ({ ...prev, primaryKeyValue: "", newValue: "" }));
      } else {
        setTestUpdateStatus("Error: " + (data.detail || "Failed to update row."));
      }
    } catch {
      setTestUpdateStatus("Error: Failed to connect to server.");
    }
  };

  const handleDeleteMetric = async (metricId) => {
    if (!window.confirm("Are you sure you want to delete this metric and all its rules/alerts?")) {
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/metrics/${metricId}`, {
        method: "DELETE"
      });
      if (res.ok) {
        fetchDashboard();
      } else {
        const errData = await res.json();
        alert(errData.detail || "Failed to delete metric.");
      }
    } catch (err) {
      console.error("Error deleting metric:", err);
      alert("Error deleting metric.");
    }
  };

  const handleDisconnect = async () => {
    try {
      await fetch(`${API_BASE}/disconnect-db`, { method: "POST" });
    } catch (err) {
      console.error("Error disconnecting:", err);
    } finally {
      setConnectedDb("");
      setTables([]);
      setSelectedTable("");
      setColumns([]);
      setSelectedColumn("");
      setMetricName("");
      setOperation("COUNT");
      setCondition("");
      setMetricsList([]);
      setActiveAlerts([]);
      setRuleMetricId("");
      setThresholdValue("");
      setTestUpdate({ tableName: "", primaryKeyColumn: "id", primaryKeyValue: "", columnName: "", newValue: "" });
      setTestColumns([]);
      setTestUpdateStatus("");
      setDbConfig({ host: "", port: "", database: "", username: "", password: "" });
    }
  };

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '2rem 1.5rem', width: '100%' }}>
      {/* ── HEADER ── */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '2rem', fontWeight: 800, background: 'linear-gradient(to right, #A78BFA, #EC4899)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            Postgres Alert System
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Real-time database metric monitoring and anomaly threshold detection</p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', flexWrap: 'wrap' }}>
          {/* Tab Switcher */}
          <nav className="nav-tabs">
            <button
              id="tab-dashboard"
              className={`nav-tab${activeTab === 'dashboard' ? ' active' : ''}`}
              onClick={() => setActiveTab('dashboard')}
            >
              📡 Dashboard
            </button>
            <button
              id="tab-admin"
              className={`nav-tab${activeTab === 'admin' ? ' active' : ''}`}
              onClick={() => setActiveTab('admin')}
            >
              🛡️ Admin Panel
              {activeAlerts.length > 0 && (
                <span style={{
                  marginLeft: '0.4rem', background: 'var(--accent-red)', color: '#fff',
                  borderRadius: '10px', padding: '0 0.4rem', fontSize: '0.68rem', fontWeight: 700
                }}>
                  {activeAlerts.length}
                </span>
              )}
            </button>
          </nav>

          {/* Connection Status */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.5rem 1rem', background: 'rgba(255, 255, 255, 0.04)', border: '1px solid var(--panel-border)', borderRadius: '30px' }}>
            <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: connectedDb ? 'var(--accent-green)' : 'var(--accent-red)', boxShadow: connectedDb ? '0 0 10px var(--accent-green-glow)' : '0 0 10px var(--accent-red-glow)' }} className={connectedDb ? 'pulsing' : ''}></span>
            <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>{connectedDb ? `Active: ${connectedDb}` : "Disconnected"}</span>
          </div>
          {connectedDb && (
            <button
              onClick={handleDisconnect}
              className="btn-danger"
              style={{ padding: '0.45rem 1rem', fontSize: '0.8rem', borderRadius: '30px', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            >
              ⏻ Disconnect
            </button>
          )}
        </div>
      </header>

      {/* ── ADMIN PANEL TAB ── */}
      {activeTab === 'admin' && (
        <AdminPanel connectedDb={connectedDb} />
      )}

      {/* ── DASHBOARD TAB ── */}
      {activeTab === 'dashboard' && (
        <>
          {/* Active Alerts Section */}
          {activeAlerts.length > 0 && (
            <section style={{ marginBottom: '2.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', marginBottom: '1.2rem', flexWrap: 'wrap' }}>
                <h2 style={{
                  fontSize: '1.2rem', fontWeight: 800,
                  color: 'var(--accent-red)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}>
                  ⚠️ ACTIVE ALERTS ({activeAlerts.length})
                </h2>
                <div style={{
                  display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
                  padding: '0.3rem 0.8rem', background: 'rgba(239,68,68,0.08)',
                  border: '1px solid rgba(239,68,68,0.2)', borderRadius: '20px',
                  fontSize: '0.75rem', fontWeight: 600, color: 'var(--accent-red)'
                }}>
                  <span className="alert-pulse-dot" /> Click a card to inspect table
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(420px, 1fr))', gap: '1.2rem' }}>
                {activeAlerts.map(alert => (
                  <div
                    key={alert.id}
                    className="alert-card"
                    onClick={() => setSelectedAlert(alert)}
                    style={{ cursor: 'pointer' }}
                  >
                    {/* Card top: badge + timestamp */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <span className="alert-card-badge">
                        <span className="alert-pulse-dot" />
                        Live Alert
                      </span>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {new Date(alert.created_at).toLocaleString()}
                      </span>
                    </div>

                    {/* Alert message */}
                    <p style={{ fontWeight: 600, fontSize: '0.92rem', lineHeight: '1.5', color: '#F1F5F9', margin: '0.8rem 0' }}>
                      {alert.message}
                    </p>

                    {/* Metadata chips */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
                      {[
                        { icon: '📋', label: 'Table', value: alert.table_name },
                        { icon: '📊', label: 'Metric', value: alert.metric_name },
                        { icon: '⚡', label: 'Rule', value: alert.rule_type + (alert.threshold_value != null ? ` ${alert.threshold_value}` : '') },
                        { icon: '🎯', label: 'Value', value: alert.trigger_value }
                      ].map(({ icon, label, value }) => (
                        <span key={label} style={{
                          fontSize: '0.72rem', padding: '0.2rem 0.55rem',
                          background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
                          borderRadius: '6px', color: '#94A3B8'
                        }}>
                          {icon} <strong style={{ color: '#CBD5E1' }}>{label}:</strong> {value}
                        </span>
                      ))}
                    </div>

                    {/* Card footer: actions */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem' }}>
                      <button className="inspect-btn" onClick={(e) => { e.stopPropagation(); setSelectedAlert(alert); }}>
                        🔍 Inspect &amp; Edit Table
                      </button>
                      <button
                        className="btn-danger"
                        style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem', borderRadius: '6px' }}
                        onClick={e => { e.stopPropagation(); handleClearAlert(alert.id); }}
                      >
                        ✓ Clear Alert
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Connect DB Panel (if disconnected) */}
          {!connectedDb && (
            <section className="glass-panel" style={{ maxWidth: '600px', margin: '0 auto' }}>
              <h2 style={{ marginBottom: '1.2rem', fontSize: '1.25rem', fontWeight: 700 }}>Connect Target PostgreSQL Database</h2>
              <form onSubmit={handleConnect} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div>
                    <label>Host</label>
                    <input type="text" value={dbConfig.host} onChange={e => setDbConfig({ ...dbConfig, host: e.target.value })} placeholder="e.g. localhost" required />
                  </div>
                  <div>
                    <label>Port</label>
                    <input type="number" value={dbConfig.port} onChange={e => setDbConfig({ ...dbConfig, port: e.target.value })} placeholder="e.g. 5432" required />
                  </div>
                </div>
                <div>
                  <label>Database Name</label>
                  <input type="text" value={dbConfig.database} onChange={e => setDbConfig({ ...dbConfig, database: e.target.value })} placeholder="e.g. my_database" required />
                </div>
                <div>
                  <label>Username</label>
                  <input type="text" value={dbConfig.username} onChange={e => setDbConfig({ ...dbConfig, username: e.target.value })} placeholder="e.g. postgres" required />
                </div>
                <div>
                  <label>Password</label>
                  <input type="password" value={dbConfig.password} onChange={e => setDbConfig({ ...dbConfig, password: e.target.value })} placeholder="Enter password" />
                </div>
                {connectionError && <p style={{ color: 'var(--accent-red)', fontSize: '0.85rem' }}>{connectionError}</p>}
                <button className="btn-primary" type="submit" disabled={connecting}>{connecting ? "Connecting..." : "Connect Database"}</button>
              </form>
            </section>
          )}

          {/* Dashboard & Configuration Grid (if connected) */}
          {connectedDb && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem', alignItems: 'start' }}>

              {/* LEFT: Metrics Configuration */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>

                {/* Create Metric */}
                <div className="glass-panel">
                  <h2 style={{ fontSize: '1.2rem', marginBottom: '1rem', fontWeight: 700 }}>1. Track a New Metric</h2>
                  <form onSubmit={handleCreateMetric} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div>
                      <label>Metric Name</label>
                      <input type="text" value={metricName} onChange={e => setMetricName(e.target.value)} placeholder="e.g. Total Invoice Sales" required />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                      <div>
                        <label>Target Table</label>
                        <select value={selectedTable} onChange={e => setSelectedTable(e.target.value)} required>
                          <option value="">Select Table...</option>
                          {tables.map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                      </div>
                      <div>
                        <label>Aggregation Mode</label>
                        <select value={operation} onChange={e => setOperation(e.target.value)}>
                          <option value="COUNT">COUNT</option>
                          <option value="SUM">SUM</option>
                          <option value="AVG">AVG</option>
                        </select>
                      </div>
                    </div>

                    {operation !== "COUNT" && (
                      <div>
                        <label>Target Column</label>
                        <select value={selectedColumn} onChange={e => setSelectedColumn(e.target.value)} required>
                          <option value="">Select Column...</option>
                          {columns.map(c => <option key={c.column_name} value={c.column_name}>{c.column_name} ({c.data_type})</option>)}
                        </select>
                      </div>
                    )}

                    <div>
                      <label>Where Condition (Optional SQL)</label>
                      <input type="text" value={condition} onChange={e => setCondition(e.target.value)} placeholder="e.g. status = 'Paid'" />
                    </div>

                    {metricCreateError && <p style={{ color: 'var(--accent-red)', fontSize: '0.85rem' }}>{metricCreateError}</p>}
                    <button className="btn-primary" type="submit">Create Metric</button>
                  </form>
                </div>

                {/* Create Alert Rule */}
                <div className="glass-panel">
                  <h2 style={{ fontSize: '1.2rem', marginBottom: '1rem', fontWeight: 700 }}>2. Create An Alert Rule</h2>
                  <form onSubmit={handleCreateRule} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div>
                      <label>Select Metric</label>
                      <select value={ruleMetricId} onChange={e => setRuleMetricId(e.target.value)} required>
                        <option value="">Select Metric...</option>
                        {metricsList.map(m => (
                          <option key={m.id} value={m.id}>{m.name} ({m.operation} on {m.table_name})</option>
                        ))}
                      </select>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                      <div>
                        <label>Rule Condition</label>
                        <select value={ruleType} onChange={e => setRuleType(e.target.value)}>
                          <option value="ABOVE">ABOVE</option>
                          <option value="BELOW">BELOW</option>
                          <option value="CHANGED">CHANGED</option>
                        </select>
                      </div>
                      {ruleType !== "CHANGED" && (
                        <div>
                          <label>Threshold Value</label>
                          <input type="text" value={thresholdValue} onChange={e => setThresholdValue(e.target.value)} placeholder="e.g. 500.00" required />
                        </div>
                      )}
                    </div>

                    {ruleCreateError && <p style={{ color: 'var(--accent-red)', fontSize: '0.85rem' }}>{ruleCreateError}</p>}
                    <button className="btn-primary" type="submit">Attach Alert Rule</button>
                  </form>
                </div>

                {/* Test Panel (Database Modifier) */}
                <div className="glass-panel">
                  <h2 style={{ fontSize: '1.2rem', marginBottom: '1.0rem', fontWeight: 700, color: 'var(--accent-blue)' }}>⚙️ Target DB Editor (Test Panel)</h2>
                  <form onSubmit={handleTestUpdate} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                      <div>
                        <label>Table</label>
                        <select value={testUpdate.tableName} onChange={e => setTestUpdate({ ...testUpdate, tableName: e.target.value })} required>
                          <option value="">Select Table...</option>
                          {tables.map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                      </div>
                      <div>
                        <label>Primary Key Column</label>
                        <input type="text" value={testUpdate.primaryKeyColumn} onChange={e => setTestUpdate({ ...testUpdate, primaryKeyColumn: e.target.value })} required />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                      <div>
                        <label>Row ID / PK Value</label>
                        <input type="text" value={testUpdate.primaryKeyValue} onChange={e => setTestUpdate({ ...testUpdate, primaryKeyValue: e.target.value })} placeholder="e.g. 1" required />
                      </div>
                      <div>
                        <label>Target Column to Edit</label>
                        <select value={testUpdate.columnName} onChange={e => setTestUpdate({ ...testUpdate, columnName: e.target.value })} required>
                          <option value="">Select Column...</option>
                          {testColumns.map(c => <option key={c.column_name} value={c.column_name}>{c.column_name}</option>)}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label>New Value</label>
                      <input type="text" value={testUpdate.newValue} onChange={e => setTestUpdate({ ...testUpdate, newValue: e.target.value })} placeholder="e.g. 99.99" required />
                    </div>

                    {testUpdateStatus && <p style={{ fontSize: '0.85rem', color: testUpdateStatus.startsWith('Error') ? 'var(--accent-red)' : 'var(--accent-green)' }}>{testUpdateStatus}</p>}
                    <button className="btn-secondary" type="submit">Submit Database Update</button>
                  </form>
                </div>

              </div>

              {/* RIGHT: Dashboard Summary */}
              <div className="glass-panel">
                <h2 style={{ fontSize: '1.25rem', marginBottom: '1.2rem', fontWeight: 700 }}>📡 Live Dashboard Metrics</h2>

                {metricsList.length === 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '3rem 0', color: 'var(--text-muted)' }}>
                    <p>No metrics configured yet.</p>
                    <p style={{ fontSize: '0.8rem' }}>Create metrics on the left to start monitoring.</p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
                    {metricsList.map(metric => (
                      <div key={metric.id} style={{ padding: '1rem', background: 'rgba(255, 255, 255, 0.03)', border: '1px solid var(--panel-border)', borderRadius: '8px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>{metric.name}</h3>
                              <button
                                onClick={() => handleDeleteMetric(metric.id)}
                                style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.3)', cursor: 'pointer', fontSize: '0.85rem', padding: '0 2px', transition: 'color 0.2s', display: 'flex', alignItems: 'center' }}
                                onMouseEnter={(e) => e.target.style.color = '#ef4444'}
                                onMouseLeave={(e) => e.target.style.color = 'rgba(255,255,255,0.3)'}
                                title="Delete Metric"
                              >
                                🗑️
                              </button>
                            </div>
                            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              {metric.operation}({metric.column_name || '*'}) on <code>{metric.table_name}</code>
                              {metric.condition && ` where ${metric.condition}`}
                            </p>
                            {metric.error_message && (
                              <div style={{ fontSize: '0.75rem', color: '#f87171', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '4px', padding: '0.4rem 0.6rem', marginTop: '0.5rem', wordBreak: 'break-word', lineHeight: '1.2' }}>
                                ⚠️ <strong>SQL Error:</strong> {metric.error_message}
                              </div>
                            )}
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <span style={{ fontSize: '1.25rem', fontWeight: 800, color: metric.error_message ? '#f87171' : 'var(--accent-purple)' }}>
                              {metric.error_message ? 'Error' : (metric.current_value !== null ? metric.current_value.toLocaleString() : 'Loading...')}
                            </span>
                          </div>
                        </div>

                        {metric.rules.length > 0 && (
                          <div style={{ marginTop: '0.8rem', paddingTop: '0.6rem', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
                            <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Active Rules:</span>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.3rem' }}>
                              {metric.rules.map(rule => (
                                <span key={rule.id} style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', background: 'rgba(139, 92, 246, 0.1)', border: '1px solid rgba(139, 92, 246, 0.2)', borderRadius: '4px', color: '#C084FC' }}>
                                  {rule.rule_type} {rule.threshold_value !== null ? rule.threshold_value : ''}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

            </div>
          )}
        </>
      )}

      {/* Table Editor Modal */}
      {selectedAlert && (
        <TableEditorModal
          alert={selectedAlert}
          onClose={() => setSelectedAlert(null)}
        />
      )}
    </div>
  );
}

export default App;
