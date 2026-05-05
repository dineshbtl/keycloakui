import { useState, useEffect, useCallback } from 'react';
import { Search, Plus, Edit, Trash2, Shield, Settings, Globe, LayoutGrid, Info } from 'lucide-react';
import { Modal, Button, Form, Input, Table, Tag, Space, Typography, message, Tooltip, Drawer, Card, Empty, Divider, Select } from 'antd';
import { syncToken } from '../adminClient';

const { Title, Text, Paragraph } = Typography;

export default function ManageAppsPage({ currentRealm }) {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  
  // Client Modal state
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [clientForm] = Form.useForm();

  // Roles Drawer state
  const [isRolesDrawerOpen, setIsRolesDrawerOpen] = useState(false);
  const [selectedClient, setSelectedClient] = useState(null);
  const [roles, setRoles] = useState([]);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [roleForm] = Form.useForm();

  // Exact names of built-in Keycloak system clients
  const internalClients = [
    'account', 'account-console', 'admin-cli', 'broker',
    'realm-management', 'security-admin-console', 'master-realm',
  ];

  const isInternalClient = (clientId) => {
    if (!clientId) return true;
    return internalClients.includes(clientId) ||
      clientId.endsWith('-realm') ||
      clientId.startsWith('__');
  };

  const fetchClients = useCallback(async () => {
    try {
      setLoading(true);
      const kc = await syncToken();
      const allClients = await kc.clients.find();
      const customClients = allClients.filter(c => !isInternalClient(c.clientId));
      setClients(customClients);
    } catch (err) {
      console.error("Failed to fetch clients:", err);
      message.error("Failed to load applications");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClients();
  }, [fetchClients, currentRealm]);

  // Client CRUD
  const handleCreateOrUpdateClient = async (values) => {
    try {
      setLoading(true);
      const kc = await syncToken();
      
      if (editingClient) {
        await kc.clients.update({ id: editingClient.id }, values);
        message.success("Application updated successfully");
      } else {
        await kc.clients.create({
          ...values,
          enabled: true,
          publicClient: true, // Defaulting to public for SPA usage
          protocol: 'openid-connect'
        });
        message.success("Application created successfully");
      }
      
      setIsClientModalOpen(false);
      clientForm.resetFields();
      setEditingClient(null);
      fetchClients();
    } catch (err) {
      console.error("Client operation failed:", err);
      message.error("Operation failed: " + (err.response?.data?.error || err.message));
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteClient = (client) => {
    Modal.confirm({
      title: 'Delete Application',
      content: `Are you sure you want to delete ${client.clientId}? All associated roles and user permissions will be lost.`,
      okText: 'Delete',
      okType: 'danger',
      onOk: async () => {
        try {
          const kc = await syncToken();
          await kc.clients.del({ id: client.id });
          message.success("Application deleted");
          fetchClients();
        } catch (err) {
          console.error(err);
          message.error("Failed to delete application");
        }
      }
    });
  };

  // Role Management
  const openRolesDrawer = async (client) => {
    setSelectedClient(client);
    setIsRolesDrawerOpen(true);
    fetchRoles(client.id);
  };

  const fetchRoles = async (clientId) => {
    try {
      setRolesLoading(true);
      const kc = await syncToken();
      const clientRoles = await kc.clients.listRoles({ id: clientId });
      setRoles(clientRoles);
    } catch (err) {
      console.error("Failed to fetch roles:", err);
      message.error("Failed to load roles");
    } finally {
      setRolesLoading(false);
    }
  };

  const handleCreateOrUpdateRole = async (values) => {
    try {
      setRolesLoading(true);
      const kc = await syncToken();
      
      if (editingRole) {
        await kc.clients.updateRole({ 
          id: selectedClient.id, 
          roleName: editingRole.name 
        }, {
          ...editingRole,
          name: values.name,
          description: values.description
        });
        message.success("Role updated");
      } else {
        await kc.clients.createRole({
          id: selectedClient.id,
          name: values.name,
          description: values.description
        });
        message.success("Role created");
      }
      
      setIsRoleModalOpen(false);
      roleForm.resetFields();
      setEditingRole(null);
      fetchRoles(selectedClient.id);
    } catch (err) {
      console.error("Role operation failed:", err);
      message.error("Operation failed: " + (err.response?.data?.error || err.message));
    } finally {
      setRolesLoading(false);
    }
  };

  const handleDeleteRole = (role) => {
    Modal.confirm({
      title: 'Delete Role',
      content: `Are you sure you want to delete the role "${role.name}" from ${selectedClient.clientId}?`,
      okText: 'Delete',
      okType: 'danger',
      onOk: async () => {
        try {
          const kc = await syncToken();
          await kc.clients.delRole({ 
            id: selectedClient.id, 
            roleName: role.name 
          });
          message.success("Role deleted");
          fetchRoles(selectedClient.id);
        } catch (err) {
          console.error(err);
          message.error("Failed to delete role");
        }
      }
    });
  };

  const columns = [
    {
      title: 'Application ID',
      dataIndex: 'clientId',
      key: 'clientId',
      render: (text) => <Text strong style={{ color: 'var(--primary-color)' }}>{text}</Text>
    },
    {
      title: 'Name',
      dataIndex: 'name',
      key: 'name',
      render: (text) => text || <Text type="secondary" italic>No Display Name</Text>
    },
    {
      title: 'Root URL',
      dataIndex: 'rootUrl',
      key: 'rootUrl',
      render: (url) => url ? <Tag icon={<Globe size={12} />} color="blue">{url}</Tag> : '—'
    },
    {
      title: 'Actions',
      key: 'actions',
      align: 'right',
      render: (_, record) => (
        <Space>
          <Tooltip title="Manage Roles">
            <Button 
              icon={<Shield size={16} />} 
              onClick={() => openRolesDrawer(record)}
            />
          </Tooltip>
          <Tooltip title="Edit Settings">
            <Button 
              icon={<Settings size={16} />} 
              onClick={() => {
                setEditingClient(record);
                clientForm.setFieldsValue(record);
                setIsClientModalOpen(true);
              }}
            />
          </Tooltip>
          <Tooltip title="Delete">
            <Button 
              danger 
              icon={<Trash2 size={16} />} 
              onClick={() => handleDeleteClient(record)}
            />
          </Tooltip>
        </Space>
      )
    }
  ];

  const filteredClients = clients.filter(c => 
    c.clientId.toLowerCase().includes(search.toLowerCase()) ||
    (c.name && c.name.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="animate-fade-in">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px' }}>
        <div>
          <Title level={2} style={{ margin: 0 }}>Application Management</Title>
          <Text type="secondary">Manage Keycloak clients, their roles, and access settings.</Text>
        </div>
        <Button 
          type="primary" 
          size="large" 
          icon={<Plus size={18} />} 
          onClick={() => {
            setEditingClient(null);
            clientForm.resetFields();
            setIsClientModalOpen(true);
          }}
          style={{ height: '45px', borderRadius: '10px' }}
        >
          Register New App
        </Button>
      </div>

      <Card className="glass" style={{ marginBottom: '24px' }}>
        <div style={{ marginBottom: '24px' }}>
          <Input 
            prefix={<Search size={16} style={{ color: 'var(--text-secondary)' }} />}
            placeholder="Search applications by ID or name..." 
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ maxWidth: 400, borderRadius: '8px' }}
            size="large"
          />
        </div>

        <Table 
          columns={columns} 
          dataSource={filteredClients} 
          loading={loading}
          rowKey="id"
          pagination={{ pageSize: 8 }}
          className="custom-antd-table"
        />
      </Card>

      {/* Client Create/Edit Modal */}
      <Modal
        title={editingClient ? "Edit Application Settings" : "Register New Application"}
        open={isClientModalOpen}
        onCancel={() => setIsClientModalOpen(false)}
        onOk={() => clientForm.submit()}
        confirmLoading={loading}
        width={600}
        centered
      >
        <Form 
          form={clientForm} 
          layout="vertical" 
          onFinish={handleCreateOrUpdateClient}
          initialValues={{ enabled: true }}
          style={{ marginTop: '20px' }}
        >
          <Form.Item 
            name="clientId" 
            label="Client ID (Unique identifier for the app)" 
            rules={[{ required: true, message: 'Please enter a unique client ID' }]}
          >
            <Input placeholder="e.g., my-awesome-app" disabled={!!editingClient} />
          </Form.Item>
          
          <Form.Item name="name" label="Display Name">
            <Input placeholder="e.g., Awesome Dashboard" />
          </Form.Item>

          <Form.Item name="description" label="Description">
            <Input.TextArea rows={2} placeholder="What does this app do?" />
          </Form.Item>

          <Divider orientation="left">Access Settings</Divider>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <Form.Item name="rootUrl" label="Root URL">
              <Input placeholder="https://app.example.com" />
            </Form.Item>
            <Form.Item name="baseUrl" label="Base URL">
              <Input placeholder="/" />
            </Form.Item>
          </div>

          <Form.Item name="redirectUris" label="Valid Redirect URIs (One per line)">
            <Select mode="tags" style={{ width: '100%' }} placeholder="https://app.example.com/*" />
          </Form.Item>

          <Form.Item name="webOrigins" label="Web Origins (CORS, One per line)">
            <Select mode="tags" style={{ width: '100%' }} placeholder="https://app.example.com" />
          </Form.Item>
        </Form>
      </Modal>

      {/* Roles Management Drawer */}
      <Drawer
        title={
          <Space>
            <Shield size={20} style={{ color: 'var(--primary-color)' }} />
            <span>Manage Roles: {selectedClient?.clientId}</span>
          </Space>
        }
        placement="right"
        width={500}
        onClose={() => setIsRolesDrawerOpen(false)}
        open={isRolesDrawerOpen}
        extra={
          <Button 
            type="primary" 
            icon={<Plus size={16} />} 
            onClick={() => {
              setEditingRole(null);
              roleForm.resetFields();
              setIsRoleModalOpen(true);
            }}
          >
            Add Role
          </Button>
        }
      >
        {rolesLoading ? (
          <div style={{ textAlign: 'center', padding: '40px' }}>Loading roles...</div>
        ) : roles.length === 0 ? (
          <Empty description="No roles defined for this app yet" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {roles.map(role => (
              <Card key={role.id} size="small" className="glass" style={{ borderLeft: '4px solid var(--primary-color)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <Text strong>{role.name}</Text>
                    <Paragraph type="secondary" style={{ marginBottom: 0, fontSize: '0.85rem' }}>
                      {role.description || "No description provided"}
                    </Paragraph>
                  </div>
                  <Space>
                    <Button 
                      size="small" 
                      type="text" 
                      icon={<Edit size={14} />} 
                      onClick={() => {
                        setEditingRole(role);
                        roleForm.setFieldsValue(role);
                        setIsRoleModalOpen(true);
                      }}
                    />
                    <Button 
                      size="small" 
                      type="text" 
                      danger 
                      icon={<Trash2 size={14} />} 
                      onClick={() => handleDeleteRole(role)}
                    />
                  </Space>
                </div>
              </Card>
            ))}
          </div>
        )}

        <Modal
          title={editingRole ? "Edit Role" : "Create New Client Role"}
          open={isRoleModalOpen}
          onCancel={() => setIsRoleModalOpen(false)}
          onOk={() => roleForm.submit()}
          confirmLoading={rolesLoading}
          centered
        >
          <Form 
            form={roleForm} 
            layout="vertical" 
            onFinish={handleCreateOrUpdateRole}
            style={{ marginTop: '20px' }}
          >
            <Form.Item 
              name="name" 
              label="Role Name" 
              rules={[{ required: true, message: 'Role name is required' }]}
            >
              <Input placeholder="e.g., manager" disabled={!!editingRole} />
            </Form.Item>
            <Form.Item name="description" label="Description">
              <Input.TextArea rows={3} placeholder="What can this role do?" />
            </Form.Item>
          </Form>
        </Modal>
      </Drawer>
    </div>
  );
}
