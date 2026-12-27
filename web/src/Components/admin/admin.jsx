import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import { auth } from '../../firebase';
import Dashboard from './dashboard.jsx';
import Bookings from './bookings.jsx';
import Analytics from './analytics.jsx';
import NewRegistrations from './newregistrations.jsx';
import Subscribers from './subscribers.jsx';
import Reports from './reports.jsx';
import QRScanner from './QRScanner.jsx';
import Payments from './payments.jsx';
import ManageEvents from './ManageEvents.jsx';
import './admin.css';

const AdminPage = () => {
    const [activeTab, setActiveTab] = useState('dashboard');
    const [isSidebarVisible, setIsSidebarVisible] = useState(true);
    const navigate = useNavigate();

    const handleLogout = async () => {
        try {
            sessionStorage.removeItem('adminLoggedIn');
            await signOut(auth);
        } catch (error) {
            console.error('Error signing out admin:', error);
        }
        navigate('/signin', { replace: true });
    };

    const toggleSidebar = () => setIsSidebarVisible((prev) => !prev);

    const renderTabContent = () => {
        try {
            switch (activeTab) {
                case 'dashboard': return <Dashboard setActiveTab={setActiveTab} />;
                case 'bookings': return <Bookings />;
                case 'analytics': return <Analytics />;
                case 'newregistrations': return <NewRegistrations />;
                case 'subscribers': return <Subscribers />;
                case 'reports': return <Reports />;
                case 'qrscanner': return <QRScanner />;
                case 'payments': return <Payments />;
                case 'manageevents': return <ManageEvents />;
                default: return <Dashboard setActiveTab={setActiveTab} />;
            }
        } catch (error) {
            console.error('Error rendering admin component:', error);
            return (
                <div>
                    <h2>Error Loading Component</h2>
                    <p>{error.message}</p>
                    <button onClick={() => setActiveTab('dashboard')}>
                        Return to Dashboard
                    </button>
                </div>
            );
        }
    };

    const navItems = [
        { id: 'dashboard', label: 'Dashboard' },
        { id: 'bookings', label: 'Bookings' },
        { id: 'payments', label: 'Payments' },
        { id: 'manageevents', label: 'Manage Events' },
        { id: 'analytics', label: 'Analytics' },
        { id: 'newregistrations', label: 'Registrations' },
        { id: 'subscribers', label: 'Subscribers' },
        { id: 'reports', label: 'Reports' },
        { id: 'qrscanner', label: 'QR Scanner' },
    ];

    return (
        <div className="admin-page-container">
            <header className="admin-header">
                <div className="admin-header-left">
                    <button onClick={toggleSidebar} className="menu-toggle-btn" aria-label="Toggle sidebar">☰</button>
                    <h1>Admin</h1>
                </div>
                <button onClick={handleLogout} className="logout-btn">Logout</button>
            </header>
            <div className="admin-main-content">
                <nav className={`sidebar-nav ${!isSidebarVisible ? 'hidden' : ''}`}>
                    {navItems.map((item) => (
                        <button
                            key={item.id}
                            onClick={() => setActiveTab(item.id)}
                            className={`sidebar-button ${activeTab === item.id ? 'active' : ''}`}
                        >
                            {item.label}
                        </button>
                    ))}
                </nav>
                <main className="admin-content-area">
                    {renderTabContent()}
                </main>
            </div>
        </div>
    );
};

export default AdminPage;
