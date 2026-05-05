import { useState, useEffect, useCallback } from 'react';
import { Search, Info, Users, LayoutGrid, CheckCircle, Shield } from 'lucide-react';
import { syncToken } from '../adminClient';

export default function AppsPage({ currentRealm }) {
  const [viewMode, setViewMode] = useState('users'); // 'users' | 'groups'
  const [data, setData] = useState({ clients: [], users: [], groups: [], access: {}, groupAccess: {}, inheritance: {} });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  // Exact names of built-in Keycloak system clients
  const internalClients = [
    'account', 'account-console', 'admin-cli', 'broker',
    'realm-management', 'security-admin-console', 'master-realm',
  ];

  // Returns true if a clientId should be hidden (system/internal client)
  const isInternalClient = (clientId) =>
    internalClients.includes(clientId) ||
    clientId.endsWith('-realm') ||      // e.g. test-realm-realm, master-realm
    clientId.startsWith('__');          // any Keycloak-internal prefixed clients

  const buildMatrix = useCallback(async () => {
    try {
      setLoading(true);
      const kc = await syncToken();
      
      const [allClients, allUsers, allGroups] = await Promise.all([
        kc.clients.find(),
        kc.users.find(),
        kc.groups.find()
      ]);
      
      const customClients = allClients.filter(c => !isInternalClient(c.clientId));
      const uiClients = [];
      const clientRolesMap = {};

      for (const c of customClients) {
          const roles = await kc.clients.listRoles({ id: c.id });
          clientRolesMap[c.id] = roles;
          uiClients.push({
            id: c.id,
            clientId: c.clientId,
            description: c.description || '',
            roles: roles || []
          });
      }

      const access = {};
      const groupAccess = {};
      const inheritance = {}; // userId -> { clientId: roleName }

      // 1. Fetch Group Access first
      for (const group of allGroups) {
        groupAccess[group.id] = {};
        const mappings = await kc.groups.listRoleMappings({ id: group.id });
        if (mappings && mappings.clientMappings) {
          for (const [clientIdKey, mappingData] of Object.entries(mappings.clientMappings)) {
            const client = customClients.find(c => c.clientId === clientIdKey);
            // Store the first role assigned as the primary UI role
            if (client && mappingData.mappings?.length > 0) {
              groupAccess[group.id][client.id] = mappingData.mappings[0].name;
            }
          }
        }
      }

      // 2. Fetch User Access and calculate Inheritance
      for (const user of allUsers) {
        access[user.id] = {};
        inheritance[user.id] = {};
        
        // Parallelize user specific fetches
        const [userMappings, userGroups] = await Promise.all([
          kc.users.listRoleMappings({ id: user.id }),
          kc.users.listGroups({ id: user.id })
        ]);

        // Mark inheritance from groups
        for (const ug of userGroups) {
          const gAccess = groupAccess[ug.id] || {};
          for (const [clientId, roleName] of Object.entries(gAccess)) {
             inheritance[user.id][clientId] = roleName;
          }
        }

        // Direct client roles
        if (userMappings && userMappings.clientMappings) {
          for (const [clientIdKey, mappingData] of Object.entries(userMappings.clientMappings)) {
            const client = customClients.find(c => c.clientId === clientIdKey);
            if (client && mappingData.mappings?.length > 0) {
              // Store the first active role found for this UI.
              access[user.id][client.id] = mappingData.mappings[0].name;
            }
          }
        }
      }

      setData({ 
        clients: uiClients, 
        users: allUsers, 
        groups: allGroups, 
        access, 
        groupAccess, 
        inheritance 
      });
    } catch (err) {
      console.error("Matrix build failed:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    buildMatrix();
  }, [buildMatrix, currentRealm]);

  const handleRoleChange = async (targetId, clientObj, newRoleName, isGroupMode) => {
    try {
      const kc = await syncToken();
      const clientId = clientObj.id;
      
      const currentRoleName = isGroupMode 
        ? data.groupAccess[targetId]?.[clientId]
        : data.access[targetId]?.[clientId];

      if (currentRoleName === newRoleName) return;

      // First, completely remove the previous mapping if it exists
      if (currentRoleName && currentRoleName !== 'NONE') {
        const oldRoleInfo = clientObj.roles.find(r => r.name === currentRoleName);
        if (oldRoleInfo) {
          if (isGroupMode) {
            await kc.groups.delClientRoleMappings({ id: targetId, clientUniqueId: clientId, roles: [{ id: oldRoleInfo.id, name: oldRoleInfo.name }] });
          } else {
            await kc.users.delClientRoleMappings({ id: targetId, clientUniqueId: clientId, roles: [{ id: oldRoleInfo.id, name: oldRoleInfo.name }] });
          }
        }
      }

      // Then, add the newly selected role if it is not "NONE"
      if (newRoleName !== 'NONE') {
        const newRoleInfo = clientObj.roles.find(r => r.name === newRoleName);
        if (newRoleInfo) {
          if (isGroupMode) {
            await kc.groups.addClientRoleMappings({ id: targetId, clientUniqueId: clientId, roles: [{ id: newRoleInfo.id, name: newRoleInfo.name }] });
          } else {
            await kc.users.addClientRoleMappings({ id: targetId, clientUniqueId: clientId, roles: [{ id: newRoleInfo.id, name: newRoleInfo.name }] });
          }
        }
      }

      // Re-fetch matrix to accurately show any deep inherited deltas
      buildMatrix();
    } catch (err) {
      console.error("Role change failed:", err);
    }
  };

  const filteredItems = viewMode === 'users' 
    ? data.users.filter(u => u.username?.toLowerCase().includes(search.toLowerCase()) || u.firstName?.toLowerCase().includes(search.toLowerCase()))
    : data.groups.filter(g => g.name?.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="animate-fade-in">
      <div className="page-header apps-toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <h1 className="page-title">Application Access Matrix</h1>
          <p className="page-subtitle">Manage which {viewMode} can access which applications.</p>
        </div>
        
        <div className="apps-view-toggle" style={{ display: 'flex', background: 'var(--bg-dark)', padding: '4px', borderRadius: '12px', border: '1px solid var(--card-border)' }}>
          <button 
            onClick={() => setViewMode('users')}
            className={`btn ${viewMode === 'users' ? 'btn-primary' : ''}`}
            style={{ padding: '8px 12px', borderRadius: '8px', border: 'none', fontSize: '0.85rem' }}
          >
            <Users size={16} /> Employees
          </button>
          <button 
            onClick={() => setViewMode('groups')}
            className={`btn ${viewMode === 'groups' ? 'btn-primary' : ''}`}
            style={{ padding: '8px 12px', borderRadius: '8px', border: 'none', fontSize: '0.85rem' }}
          >
            <Shield size={16} /> Groups
          </button>
        </div>
      </div>

      <div className="glass" style={{ padding: '24px' }}>
        {/* Toolbar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
          <div className="search-container" style={{ margin: 0, minWidth: '180px', flex: 1, maxWidth: '320px' }}>
            <Search size={16} className="search-icon" />
            <input
              type="text"
              className="search-input"
              placeholder={`Search ${viewMode}...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-secondary)', fontSize: '0.82rem', flexShrink: 0 }}>
            {loading ? 'Refreshing...' : <><Info size={14} /> Synced with Keycloak</>}
          </div>
        </div>

        {filteredItems.length === 0 && !loading ? (
          <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-secondary)' }}>
            No {viewMode} found matching your search.
          </div>
        ) : (
          <>
            {/* ── Desktop: Matrix Table ── */}
            <div className="apps-desktop-table" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
              <table className="data-table" style={{ minWidth: '480px' }}>
                <thead>
                  <tr>
                    <th style={{ minWidth: '160px' }}>{viewMode === 'users' ? 'Employee' : 'Group'}</th>
                    {data.clients.map(client => (
                      <th key={client.id} style={{ textAlign: 'center', minWidth: '120px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                          <LayoutGrid size={15} style={{ color: 'var(--primary-color)' }} />
                          <span style={{ fontSize: '0.78rem' }}>{client.clientId}</span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map(item => {
                    const id = item.id;
                    const name = viewMode === 'users' ? `${item.firstName || ''} ${item.lastName || ''}`.trim() || item.username : item.name;
                    const subtext = viewMode === 'users' ? `@${item.username}` : `${id.substring(0, 8)}...`;
                    return (
                      <tr key={id}>
                        <td style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>
                          {name}
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 400 }}>{subtext}</div>
                        </td>
                        {data.clients.map(client => {
                          const isGroupMode = viewMode === 'groups';
                          const activeRoleName = isGroupMode
                            ? data.groupAccess[id]?.[client.id]
                            : data.access[id]?.[client.id];
                          const inheritedRoleName = !isGroupMode ? data.inheritance[id]?.[client.id] : null;
                          const isInherited = !!inheritedRoleName;
                          
                          const displayRole = activeRoleName || inheritedRoleName || 'NONE';

                          return (
                            <td key={client.id} style={{ textAlign: 'center', padding: '8px' }}>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                <select 
                                   value={displayRole}
                                   onChange={(e) => handleRoleChange(id, client, e.target.value, isGroupMode)}
                                   disabled={(viewMode === 'users' && !item.enabled) || isInherited}
                                   style={{ 
                                      padding: '6px', borderRadius: '6px', border: '1px solid var(--card-border)', 
                                      background: 'var(--bg-dark)', color: 'var(--text-primary)', fontSize: '0.82rem',
                                      minWidth: '120px', cursor: isInherited ? 'not-allowed' : 'pointer'
                                   }}
                                >
                                   <option value="NONE" style={{ color: 'var(--danger-color)' }}>[ No Access ]</option>
                                   {client.roles.map(r => (
                                      <option key={r.name} value={r.name}>{r.name}</option>
                                   ))}
                                </select>
                                {isInherited && (
                                  <div title={`Inherited role "${inheritedRoleName}" from Group`} style={{ color: 'var(--primary-color)', display: 'flex' }}>
                                    <CheckCircle size={14} />
                                  </div>
                                )}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* ── Mobile: Card Layout ── */}
            <div className="apps-mobile-cards" style={{ display: 'none', flexDirection: 'column', gap: '12px' }}>
              {filteredItems.map(item => {
                const id = item.id;
                const isGroupMode = viewMode === 'groups';
                const name = isGroupMode ? item.name : (`${item.firstName || ''} ${item.lastName || ''}`.trim() || item.username);
                const subtext = isGroupMode ? `Group · ${id.substring(0, 8)}...` : `@${item.username}`;
                return (
                  <div key={id} style={{
                    background: 'rgba(255,255,255,0.03)', border: '1px solid var(--card-border)',
                    borderRadius: '12px', padding: '16px',
                  }}>
                    {/* User/Group header */}
                    <div style={{ marginBottom: '14px', paddingBottom: '12px', borderBottom: '1px solid var(--card-border)' }}>
                      <div style={{ fontWeight: 600, fontSize: '0.95rem', color: 'var(--text-primary)' }}>{name}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>{subtext}</div>
                    </div>
                    {/* App toggles */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {data.clients.map(client => {
                        const hasDirectAccess = isGroupMode
                          ? data.groupAccess[id]?.[client.id]
                          : data.access[id]?.[client.id];
                        const inheritedRoleName = !isGroupMode ? data.inheritance[id]?.[client.id] : null;
                        const isInherited = !!inheritedRoleName;
                        const displayRole = hasDirectAccess || inheritedRoleName || 'NONE';

                        return (
                          <div key={client.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <LayoutGrid size={14} style={{ color: 'var(--primary-color)', flexShrink: 0 }} />
                              <span style={{ fontSize: '0.85rem', fontWeight: 500 }}>{client.clientId}</span>
                              {isInherited && (
                                <span title={`Inherited role "${inheritedRoleName}" from Group`} style={{ color: 'var(--primary-color)', display: 'flex' }}>
                                  <CheckCircle size={12} />
                                </span>
                              )}
                            </div>
                            <select 
                               value={displayRole}
                               onChange={(e) => handleRoleChange(id, client, e.target.value, isGroupMode)}
                               disabled={(viewMode === 'users' && !item.enabled) || isInherited}
                               style={{ 
                                  padding: '4px 6px', borderRadius: '6px', border: '1px solid var(--card-border)', 
                                  background: 'var(--bg-dark)', color: 'var(--text-primary)', fontSize: '0.8rem',
                                  minWidth: '100px', cursor: isInherited ? 'not-allowed' : 'pointer'
                               }}
                            >
                               <option value="NONE" style={{ color: 'var(--danger-color)' }}>[ No Access ]</option>
                               {client.roles.map(r => (
                                  <option key={r.name} value={r.name}>{r.name}</option>
                               ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

