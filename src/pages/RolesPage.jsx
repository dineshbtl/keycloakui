import { useState, useEffect, useCallback } from 'react';
import { Shield, Search, Plus, Trash2, RefreshCw, LayoutGrid, Info } from 'lucide-react';
import { Modal, Button, Form, Input, Table, Tag, Space, Typography, message, Tooltip, Tabs, Card, Select, Empty, Divider } from 'antd';
import { syncToken } from '../adminClient';

const { Title, Text, Paragraph } = Typography;

export default function RolesPage({ currentRealm }) {
  const [activeTab, setActiveTab] = useState('realm'); // 'realm' | 'client'
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  
  // Realm Roles state
  const [realmRoles, setRealmRoles] = useState([]);
  
  // Client Roles state
  const [clients, setClients] = useState([]);
  const [selectedClientId, setSelectedClientId] = useState(null);
  const [clientRoles, setClientRoles] = useState([]);
  
  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [form] = Form.useForm();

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

  const fetchRealmRoles = useCallback(async () => {
    try {
      setLoading(true);
      const kc = await syncToken();
      const allRoles = await kc.roles.find();
      const customRoles = allRoles.filter(r => !r.name.startsWith('default-roles-') && !r.name.startsWith('uma_'));
      setRealmRoles(customRoles);
    } catch (err) {
      console.error("Failed to fetch realm roles:", err);
      message.error("Failed to load global roles");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchClients = useCallback(async () => {
    try {
      const kc = await syncToken();
      const allClients = await kc.clients.find();
      const customClients = allClients.filter(c => !isInternalClient(c.clientId));
      setClients(customClients);
      
      // Auto-select first client if none selected
      if (customClients.length > 0 && !selectedClientId) {
        setSelectedClientId(customClients[0].id);
      }
    } catch (err) {
      console.error("Failed to fetch clients:", err);
    }
  }, [selectedClientId]);

  const fetchClientRoles = useCallback(async (clientId) => {
    if (!clientId) return;
    try {
      setLoading(true);
      const kc = await syncToken();
      const roles = await kc.clients.listRoles({ id: clientId });
      setClientRoles(roles);
    } catch (err) {
      console.error("Failed to fetch client roles:", err);
      message.error("Failed to load app roles");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'realm') {
      fetchRealmRoles();
    } else {
      fetchClients();
    }
  }, [activeTab, fetchRealmRoles, fetchClients, currentRealm]);

  useEffect(() => {
    if (activeTab === 'client' && selectedClientId) {
      fetchClientRoles(selectedClientId);
    }
  }, [activeTab, selectedClientId, fetchClientRoles]);

  const handleCreateOrUpdateRole = async (values) => {
    try {
      setLoading(true);
      const kc = await syncToken();
      
      if (activeTab === 'realm') {
        if (editingRole) {
          // Keycloak admin client doesn't have a direct 'updateRealmRole' by id, usually done by name
          await kc.roles.updateByName({ name: editingRole.name }, {
            ...editingRole,
            name: values.name,
            description: values.description
          });
          message.success("Global role updated");
        } else {
          await kc.roles.create({
            name: values.name,
            description: values.description
          });
          message.success("Global role created");
        }
        fetchRealmRoles();
      } else {
        // Client Role operation
        if (editingRole) {
          await kc.clients.updateRole({ 
            id: selectedClientId, 
            roleName: editingRole.name 
          }, {
            ...editingRole,
            name: values.name,
            description: values.description
          });
          message.success("App role updated");
        } else {
          await kc.clients.createRole({
            id: selectedClientId,
            name: values.name,
            description: values.description
          });
          message.success("App role created");
        }
        fetchClientRoles(selectedClientId);
      }
      
      setIsModalOpen(false);
      setEditingRole(null);
      form.resetFields();
    } catch (err) {
      console.error("Role operation failed:", err);
      message.error("Operation failed: " + (err.response?.data?.error || err.message));
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteRole = (role) => {
    const typeLabel = activeTab === 'realm' ? 'Global Role' : 'App Role';
    Modal.confirm({
      title: `Delete ${typeLabel}`,
      content: `Are you sure you want to delete "${role.name}"? This will remove it from all assigned users.`,
      okText: 'Delete',
      okType: 'danger',
      onOk: async () => {
        try {
          const kc = await syncToken();
          if (activeTab === 'realm') {
            await kc.roles.delByName({ name: role.name });
            fetchRealmRoles();
          } else {
            await kc.clients.delRole({ 
              id: selectedClientId, 
              roleName: role.name 
            });
            fetchClientRoles(selectedClientId);
          }
          message.success("Role deleted successfully");
        } catch (err) {
          console.error(err);
          message.error("Failed to delete role");
        }
      }
    });
  };

  const columns = [
    {
      title: 'Role Name',
      dataIndex: 'name',
      key: 'name',
      render: (text) => (
        <Space>
          <Shield size={16} style={{ color: 'var(--primary-color)' }} />
          <Text strong>{text}</Text>
        </Space>
      )
    },
    {
      title: 'Description',
      dataIndex: 'description',
      key: 'description',
      render: (text) => text || <Text type="secondary">—</Text>
    },
    {
      title: 'Actions',
      key: 'actions',
      align: 'right',
      render: (_, record) => (
        <Space>
          <Tooltip title="Edit Role">
            <Button 
              icon={<Plus size={16} />} // Using Plus as a generic edit for now or could use Edit icon
              onClick={() => {
                setEditingRole(record);
                form.setFieldsValue(record);
                setIsModalOpen(true);
              }}
            />
          </Tooltip>
          <Tooltip title="Delete">
            <Button 
              danger 
              icon={<Trash2 size={16} />} 
              disabled={record.name === 'admin' || record.name === 'employee'}
              onClick={() => handleDeleteRole(record)}
            />
          </Tooltip>
        </Space>
      )
    }
  ];

  const currentData = activeTab === 'realm' ? realmRoles : clientRoles;
  const filteredData = currentData.filter(r => 
    r.name.toLowerCase().includes(search.toLowerCase()) ||
    (r.description && r.description.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="animate-fade-in">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px' }}>
        <div>
          <Title level={2} style={{ margin: 0 }}>Role Management</Title>
          <Text type="secondary">Curate global and application-level authorization levels.</Text>
        </div>
        <Button 
          type="primary" 
          size="large" 
          icon={<Plus size={18} />} 
          onClick={() => {
            setEditingRole(null);
            form.resetFields();
            setIsModalOpen(true);
          }}
          style={{ height: '45px', borderRadius: '10px' }}
        >
          {activeTab === 'realm' ? 'Create Global Role' : 'Create App Role'}
        </Button>
      </div>

      <Card className="glass" style={{ padding: '4px' }}>
        <Tabs 
          activeKey={activeTab} 
          onChange={setActiveTab}
          tabBarStyle={{ padding: '0 20px', marginBottom: '20px' }}
          items={[
            {
              key: 'realm',
              label: (
                <Space>
                  <Shield size={16} />
                  <span>Global (Realm) Roles</span>
                </Space>
              ),
            },
            {
              key: 'client',
              label: (
                <Space>
                  <LayoutGrid size={16} />
                  <span>Application Roles</span>
                </Space>
              ),
            }
          ]}
        />

        <div style={{ padding: '0 20px 20px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '20px', gap: '16px', flexWrap: 'wrap' }}>
            <Input 
              prefix={<Search size={16} style={{ color: 'var(--text-secondary)' }} />}
              placeholder="Search roles..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ maxWidth: 400, borderRadius: '8px' }}
              size="large"
            />

            {activeTab === 'client' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <Text strong>Select App:</Text>
                <Select
                  style={{ minWidth: 220 }}
                  placeholder="Choose an application"
                  value={selectedClientId}
                  onChange={setSelectedClientId}
                  size="large"
                  options={clients.map(c => ({ label: c.clientId, value: c.id }))}
                />
              </div>
            )}
          </div>

          <Table 
            columns={columns} 
            dataSource={filteredData} 
            loading={loading}
            rowKey="id"
            pagination={{ pageSize: 10 }}
            className="custom-antd-table"
            locale={{ emptyText: activeTab === 'client' && !selectedClientId ? "Please select an application first" : undefined }}
          />
        </div>
      </Card>

      <Modal
        title={editingRole ? `Edit ${activeTab === 'realm' ? 'Global' : 'App'} Role` : `Create New ${activeTab === 'realm' ? 'Global' : 'App'} Role`}
        open={isModalOpen}
        onCancel={() => setIsModalOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={loading}
        centered
      >
        <Form 
          form={form} 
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
            <Input.TextArea rows={3} placeholder="What does this role allow?" />
          </Form.Item>
          
          {activeTab === 'client' && (
            <div style={{ padding: '12px', background: 'rgba(99, 102, 241, 0.05)', borderRadius: '8px', marginBottom: '16px' }}>
              <Space>
                <Info size={14} style={{ color: 'var(--primary-color)' }} />
                <Text style={{ fontSize: '0.85rem' }}>
                  This role will be created specifically for the <strong>{clients.find(c => c.id === selectedClientId)?.clientId}</strong> application.
                </Text>
              </Space>
            </div>
          )}
        </Form>
      </Modal>
    </div>
  );
}
