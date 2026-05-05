import { useState, useEffect } from 'react';
import { Users as UsersIcon, Search, Plus, Trash2, RefreshCw, Settings, Shield, User, ChevronLeft } from 'lucide-react';
import { Modal, Button, Select, Tag, Avatar, List, Space, Typography, Input, message, Tabs, Card, Breadcrumb } from 'antd';
import { syncToken } from '../adminClient';

const { Title, Text } = Typography;

export default function GroupsPage({ currentRealm }) {
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  
  // Create Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [creating, setCreating] = useState(false);

  // Manage Group Detail State
  const [managingGroup, setManagingGroup] = useState(null);
  const [groupMembers, setGroupMembers] = useState([]);
  const [groupRoles, setGroupRoles] = useState([]);
  const [availableRoles, setAvailableRoles] = useState([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [selectedRoleToAdd, setSelectedRoleToAdd] = useState(null);

  // User Search State
  const [userResults, setUserResults] = useState([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  const fetchGroups = async () => {
    try {
      setLoading(true);
      const kc = await syncToken();
      const data = await kc.groups.find({ search: search || undefined });
      setGroups(data);
    } catch (err) {
      console.error("Failed to fetch groups:", err);
      message.error("Failed to fetch groups");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchGroups();
    }, 300);
    return () => clearTimeout(timer);
  }, [search, currentRealm]);

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;
    try {
      setCreating(true);
      const kc = await syncToken();
      await kc.groups.create({
        name: newGroupName
      });
      setIsCreateModalOpen(false);
      setNewGroupName('');
      message.success(`Group '${newGroupName}' created successfully`);
      fetchGroups();
    } catch (err) {
      console.error("Failed to create group:", err);
      message.error("Error creating group: " + err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteGroup = async (groupId, groupName) => {
    Modal.confirm({
      title: 'Delete Group',
      content: `Are you absolutely sure you want to delete the group '${groupName}'? Users within it will immediately lose access mappings.`,
      okText: 'Delete',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: async () => {
        try {
          setLoading(true);
          const kc = await syncToken();
          await kc.groups.del({ id: groupId });
          message.success("Group deleted");
          fetchGroups();
        } catch (err) {
          console.error("Failed to delete group:", err);
          message.error("Error: " + err.message);
          setLoading(false);
        }
      }
    });
  };

  const handleManageGroup = async (group) => {
    setManagingGroup(group);
    setLoadingDetails(true);
    try {
      const kc = await syncToken();
      if (availableRoles.length === 0) {
        const roles = await kc.roles.find();
        setAvailableRoles(roles.filter(r => !r.name.startsWith('default-roles-')));
      }
      
      const [members, mappingObj] = await Promise.all([
        kc.groups.listMembers({ id: group.id }),
        kc.groups.listRealmRoleMappings({ id: group.id })
      ]);
      
      setGroupMembers(members);
      setGroupRoles(mappingObj || []);
    } catch (err) {
      console.error("Failed to load group specific data:", err);
      message.error("Failed to load group details");
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleAssignRoleToGroup = async () => {
    if (!selectedRoleToAdd) return;
    try {
      setLoadingDetails(true);
      const kc = await syncToken();
      const roleObj = availableRoles.find(r => r.name === selectedRoleToAdd);
      if (!roleObj) return;

      await kc.groups.addRealmRoleMappings({
        id: managingGroup.id,
        roles: [{ id: roleObj.id, name: roleObj.name }]
      });
      
      const mappingObj = await kc.groups.listRealmRoleMappings({ id: managingGroup.id });
      setGroupRoles(mappingObj || []);
      setSelectedRoleToAdd(null);
      message.success("Role assigned successfully");
    } catch (e) {
      console.error(e);
      message.error("Assignment failed");
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleRemoveRoleFromGroup = async (roleObj) => {
    try {
      setLoadingDetails(true);
      const kc = await syncToken();
      await kc.groups.delRealmRoleMappings({
        id: managingGroup.id,
        roles: [{ id: roleObj.id, name: roleObj.name }]
      });
      const mappingObj = await kc.groups.listRealmRoleMappings({ id: managingGroup.id });
      setGroupRoles(mappingObj || []);
      message.success("Role removed");
    } catch (e) {
      console.error(e);
      message.error("Removal failed");
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleSearchUsers = async (query) => {
    if (!query || query.length < 2) return;
    try {
      setSearchingUsers(true);
      const kc = await syncToken();
      const results = await kc.users.find({ search: query, max: 10 });
      setUserResults(results.map(u => ({
        label: `${u.firstName || ''} ${u.lastName || ''} (${u.username})`,
        value: u.id
      })));
    } catch (e) {
      console.error(e);
    } finally {
      setSearchingUsers(false);
    }
  };

  const handleAddMemberToGroup = async (userId) => {
    try {
      setLoadingDetails(true);
      const kc = await syncToken();
      await kc.users.addToGroup({ id: userId, groupId: managingGroup.id });
      const members = await kc.groups.listMembers({ id: managingGroup.id });
      setGroupMembers(members);
      message.success("Member added to group");
    } catch (e) {
      console.error(e);
      message.error("Failed to add member");
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleRemoveMemberFromGroup = async (userId) => {
    try {
      setLoadingDetails(true);
      const kc = await syncToken();
      await kc.users.delFromGroup({ id: userId, groupId: managingGroup.id });
      const members = await kc.groups.listMembers({ id: managingGroup.id });
      setGroupMembers(members);
      message.success("Member removed from group");
    } catch (e) {
      console.error(e);
      message.error("Failed to remove member");
    } finally {
      setLoadingDetails(false);
    }
  };

  if (managingGroup) {
    return (
      <div className="animate-fade-in" style={{ minHeight: '100%' }}>
        {/* Detail Page Header */}
        <div style={{ marginBottom: '32px' }}>
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Button 
              type="text" 
              icon={<ChevronLeft size={18} />} 
              onClick={() => setManagingGroup(null)}
              style={{ padding: 0, height: 'auto', display: 'flex', alignItems: 'center', color: 'var(--primary-color)', fontWeight: 600 }}
            >
              Back to Groups
            </Button>
          <div className="groups-detail-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <Title level={2} style={{ margin: 0, fontWeight: 800 }}>
                  {managingGroup.name}
                </Title>
                <Breadcrumb 
                  items={[
                    { title: 'Group Management' },
                    { title: managingGroup.name },
                    { title: 'Configuration' }
                  ]} 
                />
              </div>
              <Tag color="blue" bordered={false} style={{ padding: '6px 12px', borderRadius: '8px', fontSize: '0.8rem', fontFamily: 'monospace', flexShrink: 0 }}>
                ID: {managingGroup.id.substring(0, 8)}...
              </Tag>
            </div>
          </Space>
        </div>

        <div className="glass" style={{ padding: 0, overflow: 'hidden' }}>
          <Tabs
            defaultActiveKey="members"
            size="large"
            type="line"
            style={{ padding: '0 32px' }}
            items={[
              {
                key: 'members',
                label: (
                  <Space style={{ padding: '16px 0' }}>
                    <UsersIcon size={18} />
                    Members ({groupMembers.length})
                  </Space>
                ),
                children: (
                  <div style={{ padding: '32px 0' }}>
                    <div style={{ marginBottom: '32px', maxWidth: '600px' }}>
                      <Text type="secondary" style={{ display: 'block', marginBottom: '16px' }}>
                        Search and add employees to the <strong>{managingGroup.name}</strong> group.
                      </Text>
                      <Select
                        showSearch
                        placeholder="Search by name or email..."
                        style={{ width: '100%' }}
                        size="large"
                        defaultActiveFirstOption={false}
                        suffixIcon={<Search size={18} />}
                        filterOption={false}
                        onSearch={handleSearchUsers}
                        onChange={handleAddMemberToGroup}
                        notFoundContent={searchingUsers ? 'Searching...' : null}
                        options={userResults}
                        loading={searchingUsers}
                        value={null}
                      />
                    </div>
                    
                    <List
                      loading={loadingDetails}
                      grid={{ gutter: 24, xs: 1, sm: 1, md: 2, lg: 3, xl: 3, xxl: 4 }}
                      dataSource={groupMembers}
                      locale={{ emptyText: 'No members in this group' }}
                      renderItem={member => (
                        <List.Item>
                          <Card 
                            hoverable 
                            size="small" 
                            style={{ borderRadius: '12px', background: 'rgba(255,255,255,0.02)', borderColor: 'var(--card-border)' }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                              <Avatar size={48} shape="square" style={{ backgroundColor: 'var(--primary-color)', borderRadius: '10px' }}>
                                {member.firstName ? member.firstName[0] : member.username[0].toUpperCase()}
                              </Avatar>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <Text strong block ellipsis>{member.firstName} {member.lastName || member.username}</Text>
                                <Text type="secondary" block ellipsis style={{ fontSize: '0.8rem' }}>{member.email || member.username}</Text>
                              </div>
                              <Button 
                                type="text" 
                                danger 
                                icon={<Trash2 size={16} />} 
                                onClick={() => handleRemoveMemberFromGroup(member.id)}
                              />
                            </div>
                          </Card>
                        </List.Item>
                      )}
                    />
                  </div>
                )
              },
              {
                key: 'roles',
                label: (
                  <Space style={{ padding: '16px 0' }}>
                    <Shield size={18} />
                    Access Roles
                  </Space>
                ),
                children: (
                  <div style={{ padding: '32px 0' }}>
                    <div className="groups-roles-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: '64px' }}>
                      <div>
                        <Title level={4} style={{ marginBottom: '16px' }}>Assign Access</Title>
                        <Text type="secondary" style={{ display: 'block', marginBottom: '24px' }}>
                          Select realm roles that all members of this group will inherit automatically.
                        </Text>
                        <Space.Compact style={{ width: '100%' }}>
                          <Select
                            placeholder="Select a role..."
                            style={{ flex: 1 }}
                            size="large"
                            value={selectedRoleToAdd}
                            onChange={v => setSelectedRoleToAdd(v)}
                            options={availableRoles
                              .filter(r => !groupRoles.some(gr => gr.name === r.name))
                              .map(r => ({ label: r.name, value: r.name }))
                            }
                          />
                          <Button 
                            type="primary" 
                            size="large" 
                            onClick={handleAssignRoleToGroup} 
                            loading={loadingDetails}
                          >
                            Assign
                          </Button>
                        </Space.Compact>
                      </div>

                      <div>
                        <Title level={4} style={{ marginBottom: '24px' }}>Currently Assigned Roles</Title>
                        <List
                          loading={loadingDetails}
                          dataSource={groupRoles}
                          locale={{ emptyText: 'No roles assigned yet' }}
                          renderItem={role => (
                            <List.Item
                              style={{ 
                                background: 'rgba(99, 102, 241, 0.03)', 
                                padding: '16px 20px', 
                                borderRadius: '12px', 
                                marginBottom: '12px',
                                border: '1px solid var(--card-border)'
                              }}
                              actions={[
                                <Button 
                                  type="text" 
                                  danger 
                                  icon={<Trash2 size={18} />} 
                                  onClick={() => handleRemoveRoleFromGroup(role)} 
                                />
                              ]}
                            >
                              <Space direction="vertical" size={2}>
                                <Text strong style={{ color: 'var(--primary-color)', fontSize: '1.1rem' }}>{role.name}</Text>
                                <Tag color="geekblue">Realm Role</Tag>
                              </Space>
                            </List.Item>
                          )}
                        />
                      </div>
                    </div>
                  </div>
                )
              }
            ]}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 className="page-title">Group Management</h1>
          <p className="page-subtitle">Batch assign roles and easily organize massive user hierarchies.</p>
        </div>
        <Button 
          type="primary" 
          size="large" 
          icon={<Plus size={18} />} 
          onClick={() => setIsCreateModalOpen(true)}
          style={{ height: '45px', borderRadius: '10px' }}
        >
          New Group
        </Button>
      </div>

      <div className="glass" style={{ padding: '24px' }}>
        <div className="groups-search-row" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '24px', gap: '12px' }}>
          <div style={{ display: 'flex', gap: '8px', flex: 1 }}>
            <Input 
              prefix={<Search size={16} style={{ color: 'var(--text-secondary)' }} />}
              placeholder="Search groups..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ maxWidth: 300, borderRadius: '8px' }}
            />
            <Button 
              icon={<RefreshCw size={16} className={loading ? 'spin' : ''} />} 
              onClick={fetchGroups}
              loading={loading}
            />
          </div>
        </div>

        <div className="data-table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Group Name</th>
                <th>Group ID</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && groups.length === 0 ? (
                <tr>
                  <td colSpan="3" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-secondary)' }}>
                    Loading groups...
                  </td>
                </tr>
              ) : groups.length === 0 ? (
                <tr>
                  <td colSpan="3" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-secondary)' }}>
                    No groups found! Try creating one.
                  </td>
                </tr>
              ) : (
                groups.map(group => (
                  <tr key={group.id}>
                    <td style={{ fontWeight: 600 }}>
                      <Space>
                        <UsersIcon size={16} color="var(--primary-color)" />
                        <Text strong style={{ color: 'var(--primary-color)' }}>{group.name}</Text>
                      </Space>
                    </td>
                    <td>
                      <Text type="secondary" code>{group.id}</Text>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <Space>
                        <Button 
                          icon={<Settings size={16} />} 
                          onClick={() => handleManageGroup(group)}
                        />
                        <Button 
                          danger 
                          icon={<Trash2 size={16} />} 
                          onClick={() => handleDeleteGroup(group.id, group.name)}
                        />
                      </Space>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Group Modal */}
      <Modal
        title="Create New Group"
        open={isCreateModalOpen}
        onOk={handleCreateGroup}
        onCancel={() => setIsCreateModalOpen(false)}
        confirmLoading={creating}
        okText="Create Group"
      >
        <div style={{ padding: '10px 0' }}>
          <Text type="secondary">Enter a unique name for this security group.</Text>
          <Input 
            autoFocus
            placeholder="e.g. Marketing_Team"
            value={newGroupName}
            onChange={e => setNewGroupName(e.target.value)}
            style={{ marginTop: '16px' }}
          />
        </div>
      </Modal>
    </div>
  );
}
