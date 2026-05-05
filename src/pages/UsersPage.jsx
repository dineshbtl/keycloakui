import { useState, useEffect, useCallback, useRef } from 'react';
import { Search, UserPlus, ShieldOff, Edit, Mail, Upload, Download, CheckCircle, XCircle, AlertCircle, Trash2 } from 'lucide-react';
import { Modal, Button, Form, Input, Select, Table, Tag, Space, Avatar, Typography, message, Tooltip, Progress } from 'antd';
import Papa from 'papaparse';
import keycloak from '../keycloak';
import kcAdminClient, { syncToken } from '../adminClient';
import { getDefaultAppAccess, getDefaultRole } from './SettingsPage';

const { Title, Text } = Typography;

export default function UsersPage({ currentRealm }) {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [availableRoles, setAvailableRoles] = useState([]);
  const [availableGroups, setAvailableGroups] = useState([]);
  const [loading, setLoading] = useState(false);
  
  const [addForm] = Form.useForm();
  const [editForm] = Form.useForm();

  // ── Bulk CSV Import state ────────────────────────────────────────────────
  const [importOpen, setImportOpen]       = useState(false);
  const [importRows, setImportRows]       = useState([]);   // parsed CSV rows
  const [importErrors, setImportErrors]   = useState([]);   // per-row validation errors
  const [importing, setImporting]         = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importResults, setImportResults] = useState(null); // { ok, failed }
  const fileInputRef = useRef(null);

  // Pagination & Server State
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const pageSize = 10;

  // ── CSV template ─────────────────────────────────────────────────────────
  const downloadTemplate = () => {
    const csv = Papa.unparse([
      { firstName: 'John', lastName: 'Doe',   username: 'johndoe',   email: 'john@example.com',  password: '', role: '' },
      { firstName: 'Jane', lastName: 'Smith', username: 'janesmith', email: 'jane@example.com', password: '', role: '' },
    ]);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = 'employee_import_template.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  // ── Parse & validate uploaded CSV ────────────────────────────────────────
  const handleCsvFile = (file) => {
    Papa.parse(file, {
      header: true, skipEmptyLines: true,
      complete: ({ data }) => {
        // password is optional — only firstName, lastName, username, email are required
        const REQUIRED = ['firstName', 'lastName', 'username', 'email'];
        const errors = {};
        data.forEach((row, i) => {
          const missing = REQUIRED.filter(k => !row[k]?.trim());
          if (missing.length) errors[i] = `Missing: ${missing.join(', ')}`;
        });
        setImportRows(data);
        setImportErrors(errors);
        setImportResults(null);
        setImportProgress(0);
      },
      error: () => message.error('Failed to parse CSV file'),
    });
  };

  // ── Run bulk creation ─────────────────────────────────────────────────────
  const runBulkImport = async () => {
    const validRows = importRows.filter((_, i) => !importErrors[i]);
    if (!validRows.length) return;

    setImporting(true);
    setImportProgress(0);
    let ok = 0, failed = 0;
    const failedNames = [];

    const kc = await syncToken();
    const defaultApps = getDefaultAppAccess();
    let allClients = null;
    if (defaultApps.length > 0) allClients = await kc.clients.find();

    for (let i = 0; i < validRows.length; i++) {
      const row = validRows[i];
      try {
        // Create user
        await kc.users.create({
          firstName:     row.firstName.trim(),
          lastName:      row.lastName.trim(),
          username:      row.username.trim().toLowerCase(),
          email:         row.email.trim(),
          enabled:       true,
          emailVerified: true,
          // Only set credentials if a password was provided in the CSV
          ...(row.password?.trim() ? {
            credentials: [{ type: 'password', value: row.password.trim(), temporary: false }]
          } : {}),
        });

        // Find created user
        const found = await kc.users.find({ username: row.username.trim().toLowerCase() });
        const created = found[0];

        // Assign realm role: use CSV value, fall back to Settings default
        const roleName = row.role?.trim() || getDefaultRole();
        if (created && roleName) {
          try {
            const realmRole = await kc.roles.findOneByName({ name: roleName });
            if (realmRole) {
              await kc.users.addRealmRoleMappings({
                id: created.id,
                roles: [{ id: realmRole.id, name: realmRole.name }]
              });
            }
          } catch { /* role may not exist — skip silently */ }
        }
        if (created && defaultApps.length > 0 && allClients) {
          for (const targetClientId of defaultApps) {
            const targetClient = allClients.find(c => c.clientId === targetClientId);
            if (!targetClient) continue;
            let roles = await kc.clients.listRoles({ id: targetClient.id });
            let empRole = roles.find(r => r.name === 'employee');
            if (!empRole) {
              await kc.clients.createRole({ id: targetClient.id, name: 'employee' });
              roles   = await kc.clients.listRoles({ id: targetClient.id });
              empRole = roles.find(r => r.name === 'employee');
            }
            if (empRole) {
              await kc.users.addClientRoleMappings({
                id: created.id, clientUniqueId: targetClient.id,
                roles: [{ id: empRole.id, name: empRole.name }],
              });
            }
          }
        }
        ok++;
      } catch (err) {
        console.warn('Import failed for', row.username, err);
        failedNames.push(row.username);
        failed++;
      }
      setImportProgress(Math.round(((i + 1) / validRows.length) * 100));
    }

    setImportResults({ ok, failed, failedNames });
    setImporting(false);
    if (ok > 0) fetchUsers();
  };

  const resetImport = () => {
    setImportRows([]); setImportErrors({});
    setImportResults(null); setImportProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const kc = await syncToken();
      const offset = page * pageSize;
      const searchParam = search ? { search } : {};

      // Fetch admin role members — silently skip if the role doesn't exist in this realm
      let admins = [];
      try {
        admins = await kc.roles.findUsersWithRole({ name: 'admin' }) || [];
      } catch { /* role may not exist in non-master realms */ }

      const [data, count] = await Promise.all([
        kc.users.find({ first: offset, max: pageSize, ...searchParam }),
        kc.users.count(searchParam)
      ]);

      setTotalCount(typeof count === 'number' ? count : count?.count || 0);
      const adminIds = new Set((admins || []).map(u => u.id));

      if (Array.isArray(data)) {
        // Batch-fetch realm role mappings for all users on this page in parallel
        const userList = data.map(u => ({
          key: u.id,
          id: u.id,
          username: u.username,
          firstName: u.firstName || '',
          lastName: u.lastName || '',
          email: u.email || '',
          enabled: u.enabled,
          isAdmin: adminIds.has(u.id) || u.username === 'admin',
          roles: [],
        }));

        const roleResults = await Promise.allSettled(
          userList.map(u => kc.users.listRealmRoleMappings({ id: u.id }))
        );
        roleResults.forEach((result, i) => {
          if (result.status === 'fulfilled' && Array.isArray(result.value)) {
            userList[i].roles = result.value
              .filter(r => !r.name.startsWith('default-roles-') && r.name !== 'uma_authorization' && r.name !== 'offline_access')
              .map(r => r.name);
          }
        });

        setUsers(userList);
      }
    } catch (err) {
      console.error("Error fetching users directly:", err);
      message.error("Failed to fetch users");
    } finally {
      setLoading(false);
    }
  }, [page, search, currentRealm]);

  useEffect(() => {
    const init = async () => {
      try {
        const kc = await syncToken();
        const [roles, groups] = await Promise.all([
          kc.roles.find(),
          kc.groups.find()
        ]);
        setAvailableRoles(roles.filter(r => !r.name.startsWith('default-roles-')));
        setAvailableGroups(groups);
      } catch (err) {
        console.error("Initialization failed:", err);
      }
    };
    init();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchUsers();
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchUsers]);

  const toggleStatus = async (user) => {
    try {
      const kc = await syncToken();
      await kc.users.update({ id: user.id }, { enabled: !user.enabled });
      message.success(`Employee ${user.enabled ? 'deactivated' : 'activated'}`);
      fetchUsers();
    } catch (err) {
      console.error(err);
      message.error("Action failed");
    }
  };

  const handleCreateUser = async (values) => {
    setLoading(true);
    try {
      const kc = await syncToken();
      const { role: selectedRole, groupId: selectedGroup, ...userProfile } = values;

      await kc.users.create({
        ...userProfile,
        enabled: true,
        emailVerified: true
      });

      const createdUsers = await kc.users.find({ username: values.username });
      const createdUser = createdUsers[0];

      if (createdUser) {
        // 1. Assign realm role
        if (selectedRole) {
          const role = await kc.roles.findOneByName({ name: selectedRole });
          if (role) {
            await kc.users.addRealmRoleMappings({
              id: createdUser.id,
              roles: [{ id: role.id, name: role.name }]
            });
          }
        }

        // 2. Auto-assign 'employee' client role on apps chosen in Settings.
        //    If admin saved no defaults, skip entirely.
        const defaultApps = getDefaultAppAccess(); // array of clientIds from localStorage
        if (defaultApps.length > 0) {
          try {
            const allClients = await kc.clients.find();
            for (const targetClientId of defaultApps) {
              const targetClient = allClients.find(c => c.clientId === targetClientId);
              if (!targetClient) continue;

              let clientRoles = await kc.clients.listRoles({ id: targetClient.id });
              let employeeRole = clientRoles.find(r => r.name === 'employee');

              if (!employeeRole) {
                await kc.clients.createRole({ id: targetClient.id, name: 'employee' });
                clientRoles   = await kc.clients.listRoles({ id: targetClient.id });
                employeeRole  = clientRoles.find(r => r.name === 'employee');
              }

              if (employeeRole) {
                await kc.users.addClientRoleMappings({
                  id: createdUser.id,
                  clientUniqueId: targetClient.id,
                  roles: [{ id: employeeRole.id, name: employeeRole.name }]
                });
              }
            }
          } catch (clientsErr) {
            console.warn('Could not auto-assign default app access:', clientsErr);
          }
        }

        // 3. Assign group
        if (selectedGroup) {
          await kc.users.addToGroup({
            id: createdUser.id,
            groupId: selectedGroup
          });
        }
      }

      setIsModalOpen(false);
      addForm.resetFields();
      message.success("Employee created successfully");
      fetchUsers();
    } catch (err) {
      console.error("User creation failed:", err);
      message.error("Failed to create employee: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteUser = (id, name) => {
    Modal.confirm({
      title: 'Delete Employee',
      content: `Are you sure you want to delete ${name}? This action cannot be undone.`,
      okText: 'Delete',
      okType: 'danger',
      onOk: async () => {
        try {
          const kc = await syncToken();
          await kc.users.del({ id });
          message.success("Employee removed");
          fetchUsers();
        } catch (err) {
          console.error(err);
          message.error("Failed to delete user");
        }
      }
    });
  };

  const handleEditClick = async (user) => {
    setLoading(true);
    try {
      const kc = await syncToken();
      const [roleMappings, userGroups] = await Promise.all([
        kc.users.listRealmRoleMappings({ id: user.id }),
        kc.users.listGroups({ id: user.id })
      ]);
      const roles = roleMappings.filter(r => !r.name.startsWith('default-roles-'));
      
      const userData = {
        ...user,
        role: roles.length > 0 ? roles[0].name : 'employee',
        groupId: userGroups.length > 0 ? userGroups[0].id : '',
        originalRoles: roles,
        originalGroup: userGroups.length > 0 ? userGroups[0] : null
      };
      
      setEditingUser(userData);
      editForm.setFieldsValue(userData);
      setIsEditModalOpen(true);
    } catch (err) {
      console.error("Failed to fetch user context:", err);
      message.error("Failed to load user data");
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateUser = async (values) => {
    setLoading(true);
    try {
      const kc = await syncToken();
      
      await kc.users.update({ id: editingUser.id }, {
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        username: values.username
      });

      // Role Mapping logic
      if (values.role !== editingUser.role) {
        if (editingUser.originalRoles?.length > 0) {
          await kc.users.delRealmRoleMappings({ 
            id: editingUser.id, 
            roles: editingUser.originalRoles 
          });
        }
        
        const newRole = await kc.roles.findOneByName({ name: values.role });
        if (newRole) {
          await kc.users.addRealmRoleMappings({
            id: editingUser.id,
            roles: [{ id: newRole.id, name: newRole.name }]
          });
        }
      }

      // Group logic
      if (editingUser.originalGroup && editingUser.originalGroup.id !== values.groupId) {
        await kc.users.delFromGroup({
          id: editingUser.id,
          groupId: editingUser.originalGroup.id
        });
      }

      if (values.groupId && (!editingUser.originalGroup || editingUser.originalGroup.id !== values.groupId)) {
        await kc.users.addToGroup({
          id: editingUser.id,
          groupId: values.groupId
        });
      }

      setIsEditModalOpen(false);
      setEditingUser(null);
      message.success("Employee updated");
      fetchUsers();
    } catch (err) {
      console.error("Update failed:", err);
      message.error("Failed to update: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  const columns = [
    {
      title: 'Employee',
      dataIndex: 'name',
      key: 'name',
      width: 200,
      render: (_, record) => (
        <Space size="middle" style={{ flexWrap: 'nowrap' }}>
          <Avatar 
            shape="square" 
            style={{ backgroundColor: 'var(--primary-color)', borderRadius: '8px', flexShrink: 0 }}
          >
            {record.firstName ? record.firstName[0] : record.username[0].toUpperCase()}
          </Avatar>
          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <Text strong style={{ whiteSpace: 'nowrap' }}>{record.firstName} {record.lastName}</Text>
            <Text type="secondary" style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>@{record.username}</Text>
          </div>
        </Space>
      )
    },
    {
      title: 'Email',
      dataIndex: 'email',
      key: 'email',
      width: 220,
      ellipsis: true,
      render: (email) => <Space style={{ flexWrap: 'nowrap' }}><Mail size={14} color="var(--text-secondary)" /><span style={{ whiteSpace: 'nowrap' }}>{email}</span></Space>
    },
    {
      title: 'Status',
      dataIndex: 'enabled',
      key: 'enabled',
      width: 100,
      render: (enabled) => (
        <Tag color={enabled ? 'success' : 'error'} variant="filled" style={{ borderRadius: '6px' }}>
          {enabled ? 'Active' : 'Disabled'}
        </Tag>
      )
    },
    {
      title: 'Role',
      dataIndex: 'roles',
      key: 'roles',
      width: 160,
      render: (roles) => (
        roles && roles.length > 0
          ? roles.map(r => (
              <Tag key={r} color="purple" variant="filled" style={{ borderRadius: '6px', marginBottom: '2px' }}>
                {r}
              </Tag>
            ))
          : <span style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>—</span>
      )
    },
    {
      title: 'Actions',
      key: 'actions',
      align: 'right',
      width: 130,
      render: (_, record) => (
        <Space>
          <Tooltip title={record.isAdmin ? "System Admin (Protected)" : "Edit"}>
            <Button 
              icon={<Edit size={16} />} 
              disabled={record.isAdmin}
              onClick={() => handleEditClick(record)}
            />
          </Tooltip>
          <Tooltip title={record.enabled ? "Deactivate" : "Activate"}>
            <Button 
              icon={<ShieldOff size={16} />} 
              disabled={record.isAdmin}
              onClick={() => toggleStatus(record)}
            />
          </Tooltip>
          <Tooltip title="Delete">
            <Button 
              danger 
              icon={<Trash2 size={16} />} 
              disabled={record.isAdmin}
              onClick={() => handleDeleteUser(record.id, record.username)}
            />
          </Tooltip>
        </Space>
      )
    }
  ];

  return (
    <div className="animate-fade-in">
      <div className="page-header users-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title">Employees</h1>
          <p className="page-subtitle">Managed directly via Keycloak Admin API</p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Button
            size="large"
            icon={<Upload size={16} />}
            onClick={() => { resetImport(); setImportOpen(true); }}
            style={{ height: '45px', borderRadius: '10px' }}
          >
            Import CSV
          </Button>
          <Button
            type="primary"
            size="large"
            icon={<UserPlus size={18} />}
            onClick={() => setIsModalOpen(true)}
            style={{ height: '45px', borderRadius: '10px' }}
          >
            Add Employee
          </Button>
        </div>
      </div>

      <div className="glass" style={{ padding: '24px' }}>
        <div style={{ marginBottom: '24px' }}>
          <Input 
            prefix={<Search size={16} style={{ color: 'var(--text-secondary)' }} />}
            placeholder="Search employees by name, email or username..." 
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            style={{ maxWidth: 400, borderRadius: '8px' }}
            size="large"
          />
        </div>

        <Table 
          columns={columns} 
          dataSource={users} 
          loading={loading}
          scroll={{ x: 660 }}
          pagination={{
            current: page + 1,
            pageSize: pageSize,
            total: totalCount,
            onChange: (p) => setPage(p - 1),
            showSizeChanger: false,
            style: { marginTop: '24px' }
          }}
          className="custom-antd-table"
        />
      </div>

      {/* Add Modal */}
      <Modal
        title={null}
        open={isModalOpen}
        onCancel={() => setIsModalOpen(false)}
        footer={null}
        width={500}
        centered
      >
        <div style={{ padding: '24px 8px' }}>
          <Title level={3} style={{ marginBottom: '24px' }}>Add New Employee</Title>
          <Form 
            form={addForm} 
            layout="vertical" 
            onFinish={handleCreateUser}
            initialValues={{ role: 'employee' }}
          >
            <Form.Item 
              name="email" 
              label="Email (Must match Google Email)" 
              rules={[{ required: true, type: 'email' }]}
            >
              <Input placeholder="name@company.com" size="large" />
            </Form.Item>
            <Form.Item 
              name="username" 
              label="Username" 
              rules={[{ required: true }]}
            >
              <Input placeholder="jdoe" size="large" />
            </Form.Item>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <Form.Item name="firstName" label="First Name">
                <Input size="large" />
              </Form.Item>
              <Form.Item name="lastName" label="Last Name">
                <Input size="large" />
              </Form.Item>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <Form.Item name="role" label="Assigned Role" rules={[{ required: true }]}>
                <Select size="large">
                  {availableRoles.map(role => (
                    <Select.Option key={role.id} value={role.name}>{role.name}</Select.Option>
                  ))}
                </Select>
              </Form.Item>
              <Form.Item name="groupId" label="Assigned Group">
                <Select size="large" placeholder="-- None --" allowClear>
                  {availableGroups.map(group => (
                    <Select.Option key={group.id} value={group.id}>{group.name}</Select.Option>
                  ))}
                </Select>
              </Form.Item>
            </div>
            <Space style={{ width: '100%', justifyContent: 'flex-end', marginTop: '24px' }}>
              <Button onClick={() => setIsModalOpen(false)}>Cancel</Button>
              <Button type="primary" htmlType="submit" loading={loading} size="large">
                Create Account
              </Button>
            </Space>
          </Form>
        </div>
      </Modal>

      {/* Edit Modal */}
      <Modal
        title={null}
        open={isEditModalOpen}
        onCancel={() => setIsEditModalOpen(false)}
        footer={null}
        width={500}
        centered
      >
        <div style={{ padding: '24px 8px' }}>
          <Title level={3} style={{ marginBottom: '24px' }}>Edit Employee</Title>
          <Form 
            form={editForm} 
            layout="vertical" 
            onFinish={handleUpdateUser}
          >
            <Form.Item 
              name="email" 
              label="Email" 
              rules={[{ required: true, type: 'email' }]}
            >
              <Input size="large" />
            </Form.Item>
            <Form.Item 
              name="username" 
              label="Username" 
              rules={[{ required: true }]}
            >
              <Input size="large" />
            </Form.Item>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <Form.Item name="firstName" label="First Name">
                <Input size="large" />
              </Form.Item>
              <Form.Item name="lastName" label="Last Name">
                <Input size="large" />
              </Form.Item>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <Form.Item name="role" label="Assigned Role" rules={[{ required: true }]}>
                <Select size="large">
                  {availableRoles.map(role => (
                    <Select.Option key={role.id} value={role.name}>{role.name}</Select.Option>
                  ))}
                </Select>
              </Form.Item>
              <Form.Item name="groupId" label="Assigned Group">
                <Select size="large" placeholder="-- None --" allowClear>
                  {availableGroups.map(group => (
                    <Select.Option key={group.id} value={group.id}>{group.name}</Select.Option>
                  ))}
                </Select>
              </Form.Item>
            </div>
            <Space style={{ width: '100%', justifyContent: 'flex-end', marginTop: '24px' }}>
              <Button onClick={() => setIsEditModalOpen(false)}>Cancel</Button>
              <Button type="primary" htmlType="submit" loading={loading} size="large">
                Save Changes
              </Button>
            </Space>
          </Form>
        </div>
      </Modal>

      {/* ── Bulk CSV Import Modal ── */}
      <Modal
        title={null}
        open={importOpen}
        onCancel={() => { setImportOpen(false); resetImport(); }}
        footer={null}
        width={740}
        centered
      >
        <div style={{ padding: '24px 8px' }}>
          <Title level={3} style={{ marginBottom: '6px' }}>Import Employees from CSV</Title>
          <Text type="secondary" style={{ display: 'block', marginBottom: '24px' }}>
            Upload a CSV file to create multiple employees at once. Default app access from Settings will be applied automatically.
          </Text>

          {/* Template download */}
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '12px 16px', borderRadius: '10px', marginBottom: '20px',
            background: 'rgba(99,102,241,0.06)', border: '1px solid rgba(99,102,241,0.2)',
          }}>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Required: <code style={{ color: 'var(--primary-color)' }}>firstName, lastName, username, email</code>
              &nbsp;· Optional: <code style={{ color: 'var(--text-secondary)' }}>role</code>
            </div>
            <Button size="small" icon={<Download size={14} />} onClick={downloadTemplate}>
              Download Template
            </Button>
          </div>

          {/* File drop zone */}
          {!importResults && (
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={e => e.preventDefault()}
              onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleCsvFile(f); }}
              style={{
                border: '2px dashed var(--card-border)', borderRadius: '12px',
                padding: '32px', textAlign: 'center', cursor: 'pointer',
                background: 'rgba(255,255,255,0.02)', marginBottom: '20px',
                transition: 'border-color 0.2s',
              }}
              onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--primary-color)'}
              onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--card-border)'}
            >
              <Upload size={32} style={{ color: 'var(--text-secondary)', marginBottom: '12px' }} />
              <div style={{ fontWeight: 600, marginBottom: '4px' }}>Click to select or drag & drop a CSV file</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>Only .csv files are accepted</div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                style={{ display: 'none' }}
                onChange={e => { const f = e.target.files[0]; if (f) handleCsvFile(f); }}
              />
            </div>
          )}

          {/* Preview table */}
          {importRows.length > 0 && !importResults && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <Text strong>{importRows.length} row{importRows.length !== 1 ? 's' : ''} found
                  {Object.keys(importErrors).length > 0 && (
                    <span style={{ color: 'var(--danger-color)', marginLeft: '8px' }}>
                      · {Object.keys(importErrors).length} with errors (will be skipped)
                    </span>
                  )}
                </Text>
                <Button size="small" onClick={resetImport}>Clear</Button>
              </div>

              <div style={{ maxHeight: '260px', overflowY: 'auto', marginBottom: '20px', border: '1px solid var(--card-border)', borderRadius: '10px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead>
                    <tr style={{ background: 'rgba(0,0,0,0.15)' }}>
                      {['#', 'First Name', 'Last Name', 'Username', 'Email', 'Status'].map(h => (
                        <th key={h} style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: 'var(--text-secondary)' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {importRows.map((row, i) => {
                      const hasErr = !!importErrors[i];
                      return (
                        <tr key={i} style={{ background: hasErr ? 'rgba(239,68,68,0.06)' : 'transparent', borderTop: '1px solid var(--card-border)' }}>
                          <td style={{ padding: '8px 12px', color: 'var(--text-secondary)' }}>{i + 1}</td>
                          <td style={{ padding: '8px 12px' }}>{row.firstName}</td>
                          <td style={{ padding: '8px 12px' }}>{row.lastName}</td>
                          <td style={{ padding: '8px 12px' }}>{row.username}</td>
                          <td style={{ padding: '8px 12px' }}>{row.email}</td>
                          <td style={{ padding: '8px 12px' }}>
                            {hasErr
                              ? <span style={{ color: 'var(--danger-color)', display: 'flex', alignItems: 'center', gap: '4px' }}><XCircle size={13} /> {importErrors[i]}</span>
                              : <span style={{ color: 'var(--success-color)', display: 'flex', alignItems: 'center', gap: '4px' }}><CheckCircle size={13} /> Ready</span>
                            }
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Progress */}
              {importing && (
                <div style={{ marginBottom: '20px' }}>
                  <Progress percent={importProgress} status="active" strokeColor="var(--primary-color)" />
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '6px' }}>
                    Creating employees… {importProgress}%
                  </div>
                </div>
              )}

              <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
                <Button onClick={() => { setImportOpen(false); resetImport(); }}>Cancel</Button>
                <Button
                  type="primary"
                  loading={importing}
                  disabled={importRows.filter((_, i) => !importErrors[i]).length === 0}
                  onClick={runBulkImport}
                  icon={<Upload size={15} />}
                >
                  Import {importRows.filter((_, i) => !importErrors[i]).length} Employee{importRows.filter((_, i) => !importErrors[i]).length !== 1 ? 's' : ''}
                </Button>
              </Space>
            </>
          )}

          {/* Results summary */}
          {importResults && (
            <div style={{ textAlign: 'center', padding: '16px 0' }}>
              <CheckCircle size={48} color="var(--success-color)" style={{ marginBottom: '16px' }} />
              <Title level={4} style={{ marginBottom: '8px' }}>Import Complete</Title>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '32px', marginBottom: '24px' }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--success-color)' }}>{importResults.ok}</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Created</div>
                </div>
                {importResults.failed > 0 && (
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--danger-color)' }}>{importResults.failed}</div>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Failed</div>
                  </div>
                )}
              </div>
              {importResults.failedNames.length > 0 && (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '20px' }}>
                  Failed usernames: {importResults.failedNames.join(', ')} (may already exist)
                </div>
              )}
              <Button type="primary" onClick={() => { setImportOpen(false); resetImport(); }}>Done</Button>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
