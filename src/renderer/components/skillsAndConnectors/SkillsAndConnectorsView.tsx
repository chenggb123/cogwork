import {
  AdjustmentsHorizontalIcon,
  ArrowUpTrayIcon,
  ChatBubbleOvalLeftEllipsisIcon,
  LinkIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import type { SkillSecurityReport as SkillSecurityReportData } from '../../../main/libs/skillSecurity/skillSecurityTypes';
import { selectEnterpriseAccountContext } from '../../features/enterpriseAccount/selectors';
import { i18nService } from '../../services/i18n';
import { kitService } from '../../services/kit';
import { mcpService } from '../../services/mcp';
import { skillService } from '../../services/skill';
import type { RootState } from '../../store';
import { setMcpServers } from '../../store/slices/mcpSlice';
import { setSkills } from '../../store/slices/skillSlice';
import { emitToast } from '../../utils/toast';
import Modal from '../common/Modal';
import ComposeIcon from '../icons/ComposeIcon';
import SearchIcon from '../icons/SearchIcon';
import SidebarToggleIcon from '../icons/SidebarToggleIcon';
import { reportKitAction } from '../kits/analytics';
import PluginsManager from '../kits/PluginsManager';
import McpServerFormModal from '../mcp/McpServerFormModal';
import { SkillsManager } from '../skills';
import { reportSkillAction } from '../skills/analytics';
import SkillSecurityReport from '../skills/SkillSecurityReport';
import SkillsWorkspace from '../skills/SkillsWorkspace';
import { SkillTab } from '../skills/skillTabs';
import { ToastTone } from '../Toast';
import { MODAL_OVERLAY_CONFIRM_CLASS, MODAL_SURFACE_CLASS } from '../ui/overlayStyles';
import { MAC_TRAFFIC_LIGHT_INSET_CLASS } from '../window/windowZoom';
import CapabilityManagerModal from './CapabilityManagerModal';
import CreationActionMenu, { type CreationAction } from './CreationActionMenu';
import {
  SKILLS_CONNECTORS_SECTION_LABEL_KEYS,
  SKILLS_CONNECTORS_SECTION_ORDER,
  SkillsConnectorsSection,
} from './sections';
import ZipUploadModal from './ZipUploadModal';

interface SkillsAndConnectorsViewProps {
  activeSection: SkillsConnectorsSection;
  onReturnToTask?: (sessionId: string) => Promise<void>;
  onSectionChange: (section: SkillsConnectorsSection) => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  onNewChat?: () => void;
  onCreateSkillByChat?: () => void;
  onUseSkill?: (skillId: string) => void;
  onTryAsking?: (text: string, kitId: string) => void;
  onUseKit?: (kitId: string) => void;
  updateBadge?: React.ReactNode;
  skillsReadOnly?: boolean;
  customSkillManagementDisabled?: boolean;
  canSubmitPersonalSkill?: boolean;
  showSkills?: boolean;
  showKits?: boolean;
  showConnectors?: boolean;
}

const SkillsAndConnectorsView: React.FC<SkillsAndConnectorsViewProps> = ({
  activeSection,
  onSectionChange,
  isSidebarCollapsed,
  onToggleSidebar,
  onNewChat,
  onCreateSkillByChat,
  onUseSkill,
  onTryAsking,
  onUseKit,
  updateBadge,
  skillsReadOnly,
  customSkillManagementDisabled,
  canSubmitPersonalSkill,
  showSkills = true,
  showKits = true,
  showConnectors = true,
}) => {
  const dispatch = useDispatch();
  const enterpriseAccountContext = useSelector(selectEnterpriseAccountContext);
  const mcpServers = useSelector((state: RootState) => state.mcp.servers);
  const isMac = window.electron.platform === 'darwin';
  const isWindows = window.electron.platform === 'win32';
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [managerInitialTab, setManagerInitialTab] = useState<'plugins' | 'skills' | 'connectors' | null>(null);
  const [skillsManagerOpen, setSkillsManagerOpen] = useState<{
    initialTab: SkillTab;
    query: string;
  } | null>(null);
  const [uploadPluginOpen, setUploadPluginOpen] = useState(false);
  const [uploadSkillOpen, setUploadSkillOpen] = useState(false);
  const [createConnectorOpen, setCreateConnectorOpen] = useState(false);
  const [skillSecurityReport, setSkillSecurityReport] = useState<SkillSecurityReportData | null>(null);
  const [skillSecurityBlocked, setSkillSecurityBlocked] = useState(false);
  const [pendingSkillInstallId, setPendingSkillInstallId] = useState<string | null>(null);
  const [confirmingSkillInstall, setConfirmingSkillInstall] = useState(false);

  const customMcpManagementDisabled = (
    enterpriseAccountContext?.clientPolicy?.features?.customMcpManagement === false
  );

  const visibleSections = SKILLS_CONNECTORS_SECTION_ORDER.filter((section) => {
    if (section === SkillsConnectorsSection.Experts) return false;
    if (section === SkillsConnectorsSection.Skills) return showSkills;
    if (section === SkillsConnectorsSection.Kits) return showKits;
    if (section === SkillsConnectorsSection.Connectors) return showConnectors;
    return false;
  });
  const effectiveSection = visibleSections.includes(activeSection)
    ? activeSection
    : visibleSections[0] ?? SkillsConnectorsSection.Kits;

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0 });
    setSearchQuery('');
  }, [effectiveSection]);

  const handleSectionSelect = (section: SkillsConnectorsSection) => {
    if (section === effectiveSection) return;
    if (section === SkillsConnectorsSection.Kits) {
      reportKitAction('section_change', {
        source: 'skills_connectors_view',
        fromSection: effectiveSection,
        targetSection: section,
      });
    } else {
      reportSkillAction('section_change', {
        source: 'skills_connectors_view',
        fromSection: effectiveSection,
        targetSection: section,
      });
    }
    onSectionChange(section);
  };

  const fileNameFromPath = (filePath: string): string => (
    filePath.split(/[\\/]/u).pop()?.replace(/\.zip$/iu, '') || 'Local plugin'
  );

  const handleUploadPlugin = async (filePath: string) => {
    const result = await kitService.installLocalPlugin(filePath);
    if (!result.success) return result;
    emitToast(
      i18nService.t('creationPluginUploaded').replace('{name}', fileNameFromPath(filePath)),
      ToastTone.Success,
    );
    return { success: true };
  };

  const handleUploadSkill = async (filePath: string) => {
    const result = await skillService.downloadSkill(filePath);
    if (!result.success) {
      return {
        success: false,
        error: result.error || i18nService.t('skillDownloadFailed'),
      };
    }
    if (result.auditReport && result.pendingInstallId) {
      setSkillSecurityReport(result.auditReport);
      setSkillSecurityBlocked(Boolean(result.highRiskInstallBlockedByPolicy));
      setPendingSkillInstallId(result.pendingInstallId);
      return { success: true };
    }
    if (result.skills) dispatch(setSkills(result.skills));
    emitToast(i18nService.t('skillImportSuccess'), ToastTone.Success);
    return { success: true };
  };

  const handleSkillSecurityAction = async (
    action: 'install' | 'installDisabled' | 'cancel',
  ) => {
    if (!pendingSkillInstallId) return;
    if (skillSecurityBlocked && action !== 'cancel') return;
    setConfirmingSkillInstall(true);
    try {
      const result = await skillService.confirmInstall(pendingSkillInstallId, action);
      if (result.success && result.skills) {
        dispatch(setSkills(result.skills));
        if (action !== 'cancel') {
          emitToast(i18nService.t('skillImportSuccess'), ToastTone.Success);
        }
      } else if (result.error) {
        emitToast(result.error, ToastTone.Error);
      }
    } catch {
      emitToast(i18nService.t('skillInstallFailed'), ToastTone.Error);
    } finally {
      setSkillSecurityReport(null);
      setSkillSecurityBlocked(false);
      setPendingSkillInstallId(null);
      setConfirmingSkillInstall(false);
    }
  };

  const handleCreateConnector = async (data: Parameters<typeof mcpService.createServer>[0]) => {
    const result = await mcpService.createServer(data);
    if (!result.success) {
      emitToast(
        result.error || i18nService.t('mcpCreateFailed'),
        ToastTone.Error,
      );
      return;
    }
    if (result.servers) dispatch(setMcpServers(result.servers));
    emitToast(i18nService.t('creationConnectorCreated'), ToastTone.Success);
    setCreateConnectorOpen(false);
  };

  const creationActions: CreationAction[] = [
    {
      id: 'upload-plugin',
      label: i18nService.t('creationUploadPlugin'),
      description: i18nService.t('creationUploadPluginHint'),
      icon: <ArrowUpTrayIcon />,
      disabled: Boolean(skillsReadOnly || customSkillManagementDisabled),
      onSelect: () => setUploadPluginOpen(true),
    },
    {
      id: 'create-skill-by-chat',
      label: i18nService.t('creationCreateSkillByChat'),
      description: i18nService.t('creationCreateSkillByChatHint'),
      icon: <ChatBubbleOvalLeftEllipsisIcon />,
      dividerBefore: true,
      disabled: Boolean(skillsReadOnly || customSkillManagementDisabled || !onCreateSkillByChat),
      onSelect: () => onCreateSkillByChat?.(),
    },
    {
      id: 'upload-skill',
      label: i18nService.t('creationUploadSkill'),
      description: i18nService.t('creationUploadSkillHint'),
      icon: <ArrowUpTrayIcon />,
      disabled: Boolean(skillsReadOnly || customSkillManagementDisabled),
      onSelect: () => setUploadSkillOpen(true),
    },
    {
      id: 'create-connector',
      label: i18nService.t('creationCreateConnector'),
      description: customMcpManagementDisabled
        ? i18nService.t('creationCustomConnectorDisabled')
        : i18nService.t('creationCreateConnectorHint'),
      icon: <LinkIcon />,
      dividerBefore: true,
      disabled: customMcpManagementDisabled,
      onSelect: () => setCreateConnectorOpen(true),
    },
  ];

  return (
    <div
      data-skin-management-page="true"
      className="relative z-10 flex h-full min-w-0 flex-1 flex-col bg-background"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-0 h-[340px]"
        style={{
          background: 'radial-gradient(900px 280px at 82% -8%, color-mix(in srgb, var(--lobster-primary) 9%, transparent), transparent 65%)',
        }}
      />
      <div className="draggable flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border px-4 sm:px-6">
        <div className="non-draggable flex min-w-0 items-center gap-3">
          {isSidebarCollapsed && !isWindows && (
            <div className={`flex items-center gap-1 ${isMac ? MAC_TRAFFIC_LIGHT_INSET_CLASS : ''}`}>
              <button
                type="button"
                onClick={onToggleSidebar}
                aria-label={i18nService.t('expertExpandSidebar')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                <SidebarToggleIcon className="h-4 w-4" isCollapsed />
              </button>
              <button
                type="button"
                onClick={onNewChat}
                aria-label={i18nService.t('newChat')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                <ComposeIcon className="h-4 w-4" />
              </button>
              {updateBadge}
            </div>
          )}
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="truncate text-secondary">{i18nService.t('skillsConnectorsEyebrow')}</span>
            <span className="text-secondary/45" aria-hidden="true">/</span>
            <span className="truncate font-semibold text-foreground">
              {i18nService.t('skillsAndConnectorsTitle')}
            </span>
          </div>
        </div>
      </div>

      <div ref={scrollContainerRef} className="flex-1 min-h-0 overflow-y-auto [scrollbar-gutter:stable]">
        <div className="relative z-10 mx-auto w-full max-w-[1180px] px-4 pb-7 pt-4 sm:px-7">
          <div className="mb-4 flex flex-wrap items-center gap-3 border-b border-border">
            <div
              role="tablist"
              aria-label={i18nService.t('skillsAndConnectorsTitle')}
              className="flex h-11 shrink-0 items-center gap-6"
            >
              {visibleSections.map((section) => {
                const isActive = effectiveSection === section;
                return (
                  <button
                    key={section}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleSectionSelect(section)}
                    className={`relative inline-flex h-11 shrink-0 items-center px-0.5 text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 ${
                      isActive ? 'text-foreground' : 'text-secondary hover:text-foreground'
                    }`}
                  >
                    {i18nService.t(SKILLS_CONNECTORS_SECTION_LABEL_KEYS[section])}
                    {isActive && (
                      <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-0.5 rounded-full bg-primary" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="ml-auto flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2 pb-2">
              <label className="relative min-w-[150px] flex-1 sm:w-[260px] sm:flex-none">
                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={event => setSearchQuery(event.target.value)}
                  placeholder={i18nService.t(
                    effectiveSection === SkillsConnectorsSection.Kits
                      ? 'kitSearchPlaceholder'
                      : 'searchSkills',
                  )}
                  aria-label={i18nService.t(
                    effectiveSection === SkillsConnectorsSection.Kits
                      ? 'kitSearchPlaceholder'
                      : 'searchSkills',
                  )}
                  className="h-9 w-full rounded-[10px] border border-border bg-surface pl-9 pr-3 text-[13px] text-foreground placeholder:text-secondary focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15"
                />
              </label>
              <button
                type="button"
                onClick={() => setManagerInitialTab(
                  effectiveSection === SkillsConnectorsSection.Kits
                    ? 'plugins'
                    : effectiveSection === SkillsConnectorsSection.Connectors
                      ? 'connectors'
                      : 'skills',
                )}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] border border-border bg-surface px-3 text-[13px] font-semibold text-foreground transition-colors hover:border-primary/20 hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                <AdjustmentsHorizontalIcon className="h-4 w-4" />
                {i18nService.t('manageCapabilities')}
              </button>
              <CreationActionMenu actions={creationActions} />
            </div>
          </div>

          {effectiveSection === SkillsConnectorsSection.Kits ? (
            <PluginsManager
              onTryAsking={onTryAsking}
              onUseKit={onUseKit}
              installDisabled={skillsReadOnly}
              hideDescription
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
            />
          ) : (
            <SkillsWorkspace
              readOnly={skillsReadOnly}
              customSkillManagementDisabled={customSkillManagementDisabled}
              searchQuery={searchQuery}
              onUseSkill={onUseSkill}
            />
          )}
        </div>
      </div>

      {managerInitialTab && (
        <CapabilityManagerModal
          initialTab={managerInitialTab}
          onClose={() => setManagerInitialTab(null)}
          onUseSkill={onUseSkill}
          onUseKit={onUseKit}
          canSubmitPersonalSkill={canSubmitPersonalSkill}
        />
      )}

      {skillsManagerOpen && (
        <Modal
          onClose={() => setSkillsManagerOpen(null)}
          ariaLabelledby="skills-manager-modal-title"
          overlayClassName={MODAL_OVERLAY_CONFIRM_CLASS}
          className={`flex h-[min(860px,calc(100vh-48px))] w-[min(1120px,calc(100vw-32px))] flex-col overflow-hidden rounded-[20px] p-0 ${MODAL_SURFACE_CLASS}`}
        >
          <div className="relative flex h-14 shrink-0 items-center justify-center px-14">
            <h2 id="skills-manager-modal-title" className="m-0 text-base font-semibold text-foreground">
              {i18nService.t('manageSkills')}
            </h2>
            <button
              type="button"
              aria-label={i18nService.t('pluginManagerClose')}
              onClick={() => setSkillsManagerOpen(null)}
              className="absolute right-3.5 top-3 inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary hover:bg-surface-raised hover:text-foreground"
            >
              <XMarkIcon className="h-4 w-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
            <SkillsManager
              readOnly={skillsReadOnly}
              customSkillManagementDisabled={customSkillManagementDisabled}
              onCreateByChat={() => {
                setSkillsManagerOpen(null);
                onCreateSkillByChat?.();
              }}
              onUseSkill={(skillId) => {
                setSkillsManagerOpen(null);
                onUseSkill?.(skillId);
              }}
              initialTab={skillsManagerOpen.initialTab}
              hideDescription
              searchQuery={skillsManagerOpen.query}
              onSearchQueryChange={query => setSkillsManagerOpen(current => (
                current ? { ...current, query } : current
              ))}
            />
          </div>
        </Modal>
      )}

      {uploadPluginOpen && (
        <ZipUploadModal
          title={i18nService.t('creationUploadPlugin')}
          description={i18nService.t('creationUploadPluginDropPrefix')}
          bullets={[
            i18nService.t('creationUploadPluginBulletOne'),
            i18nService.t('creationUploadPluginBulletTwo'),
          ]}
          busyLabel={i18nService.t('creationUploadPluginBusy')}
          onClose={() => setUploadPluginOpen(false)}
          onSelect={handleUploadPlugin}
        />
      )}

      {uploadSkillOpen && (
        <ZipUploadModal
          title={i18nService.t('creationUploadSkill')}
          description={i18nService.t('creationUploadSkillDropPrefix')}
          bullets={[
            i18nService.t('creationUploadSkillBulletOne'),
            i18nService.t('creationUploadSkillBulletTwo'),
          ]}
          busyLabel={i18nService.t('creationUploadSkillBusy')}
          onClose={() => setUploadSkillOpen(false)}
          onSelect={handleUploadSkill}
        />
      )}

      <McpServerFormModal
        isOpen={createConnectorOpen}
        server={null}
        initialTransportType="http"
        titleOverride={i18nService.t('creationCreateConnector')}
        subtitle={i18nService.t('creationCreateConnectorSubtitle')}
        existingNames={mcpServers.map(server => server.name)}
        onClose={() => setCreateConnectorOpen(false)}
        onSave={(data) => { void handleCreateConnector(data); }}
      />

      {skillSecurityReport && (
        <SkillSecurityReport
          report={skillSecurityReport}
          blockedByPolicy={skillSecurityBlocked}
          isLoading={confirmingSkillInstall}
          onAction={action => { void handleSkillSecurityAction(action); }}
        />
      )}
    </div>
  );
};

export default SkillsAndConnectorsView;
