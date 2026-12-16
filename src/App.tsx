/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {useState} from 'react';
import {AppShell} from './components/layout/AppShell';
import {BulkGeneratorPage} from './pages/BulkGeneratorPage';
import {CardPreviewExportPage} from './pages/CardPreviewExportPage';
import {CreateFarmerIdPage} from './pages/CreateFarmerIdPage';
import {DashboardPage} from './pages/DashboardPage';
import {DataReviewPage} from './pages/DataReviewPage';
import {HelpPage} from './pages/HelpPage';
import {PrivacyPage} from './pages/PrivacyPage';
import {SessionHistoryPage} from './pages/SessionHistoryPage';
import {SettingsPage} from './pages/SettingsPage';
import {TemplatesPage} from './pages/TemplatesPage';
import {TemplateStudioPage} from './pages/TemplateStudioPage';
import {AppStateProvider, useAppState} from './stores/AppStateContext';

const AppContent: React.FC = () => {
  const {route, setRoute} = useAppState();
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);

  const handleQuickUploadFromDashboard = (file: File) => {
    setPendingUploadFile(file);
    setRoute('create');
  };

  return (
    <AppShell>
      {route === 'dashboard' && (
        <DashboardPage onQuickUploadFile={handleQuickUploadFromDashboard} />
      )}
      {route === 'create' && (
        <CreateFarmerIdPage
          pendingFile={pendingUploadFile}
          onPendingFileConsumed={() => setPendingUploadFile(null)}
        />
      )}
      {route === 'review' && <DataReviewPage />}
      {route === 'card-preview' && <CardPreviewExportPage />}
      {route === 'bulk' && <BulkGeneratorPage />}
      {route === 'template-studio' && <TemplateStudioPage />}
      {route === 'templates' && <TemplatesPage />}
      {route === 'session-history' && <SessionHistoryPage />}
      {route === 'settings' && <SettingsPage />}
      {route === 'privacy' && <PrivacyPage />}
      {route === 'help' && <HelpPage />}
    </AppShell>
  );
};

export default function App() {
  return (
    <AppStateProvider>
      <AppContent />
    </AppStateProvider>
  );
}
