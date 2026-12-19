import React, { useEffect, useState } from 'react';

import type { LocalResourceInstance } from '../../../shared/resources/localInstances';
import type {
  SkillSubmissionMode,
  SkillSubmissionRecord,
} from '../../../shared/skills/constants';
import { i18nService } from '../../services/i18n';
import { skillService } from '../../services/skill';
import type { Skill } from '../../types/skill';
import Modal from '../common/Modal';
import { MODAL_OVERLAY_CLASS, MODAL_SURFACE_CLASS } from '../ui/overlayStyles';

interface SkillSubmissionModalProps {
  skill: Skill;
  instance?: LocalResourceInstance | null;
  onClose: () => void;
  onSubmitted?: (submission: SkillSubmissionRecord) => void;
}

const SkillSubmissionModal: React.FC<SkillSubmissionModalProps> = ({
  skill,
  instance,
  onClose,
  onSubmitted,
}) => {
  const canUpdateSource = Boolean(instance?.forkedFromStoreId);
  const [mode, setMode] = useState<SkillSubmissionMode>(
    canUpdateSource ? 'update' : 'new',
  );
  const [name, setName] = useState(skill.name);
  const [nameEn, setNameEn] = useState('');
  const [description, setDescription] = useState(skill.description);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SkillSubmissionRecord | null>(null);
  const [previous, setPrevious] = useState<SkillSubmissionRecord | null>(null);
  const [showForm, setShowForm] = useState(true);

  useEffect(() => {
    let active = true;
    void skillService.listSkillSubmissions().then((response) => {
      if (!active || !response.success || !response.submissions?.length) return;
      const sourceId = instance?.forkedFromStoreId || '';
      const latest = response.submissions.find((item) => (
        item.mode === 'update'
          ? Boolean(sourceId) && item.sourceSkillId === sourceId
          : !item.sourceSkillId && item.requestedName === skill.name
      ));
      if (!latest) return;
      setPrevious(latest);
      setShowForm(latest.status === 'rejected');
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [instance?.forkedFromStoreId, skill.name]);

  const handleSubmit = async () => {
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    setError('');
    const response = await skillService.submitSkillToStore({
      requestId: crypto.randomUUID(),
      skillId: skill.id,
      mode,
      requestedName: name.trim(),
      requestedNameEn: nameEn.trim() || undefined,
      description: description.trim() || undefined,
      submitterNote: note.trim() || undefined,
    });
    setSubmitting(false);
    if (!response.success || !response.submission) {
      setError(response.error || i18nService.t('skillSubmitFailed'));
      return;
    }
    setResult(response.submission);
    setShowForm(false);
    onSubmitted?.(response.submission);
  };

  const displayed = result ?? (!showForm ? previous : null);
  const scanKey = displayed?.scanStatus === 'blocked'
    ? 'skillSubmitScanBlocked'
    : displayed?.scanStatus === 'warning'
      ? 'skillSubmitScanWarning'
      : 'skillSubmitScanPassed';
  const statusKey = displayed?.status === 'approved'
    ? 'skillSubmitStatusApproved'
    : displayed?.status === 'rejected'
      ? 'skillSubmitStatusRejected'
      : 'skillSubmitStatusPending';

  return (
    <Modal
      onClose={onClose}
      overlayClassName={MODAL_OVERLAY_CLASS}
      className={`modal-content w-full max-w-md p-5 ${MODAL_SURFACE_CLASS}`}
      ariaLabelledby="skill-submission-dialog-title"
    >
      <div id="skill-submission-dialog-title" className="text-lg font-semibold text-foreground">
        {i18nService.t('skillSubmitToStore')}
      </div>
      <p className="mt-2 text-xs leading-relaxed text-secondary">
        {i18nService.t('skillSubmitToStoreHint')}
      </p>

      {displayed ? (
        <div className="mt-4 space-y-3">
          <div className="rounded-lg border border-border bg-surface-raised p-3 text-sm text-foreground">
            {i18nService.t(statusKey)}
            {displayed.status === 'approved' && displayed.approvedVersion
              ? ` · v${displayed.approvedVersion}`
              : ''}
          </div>
          {displayed.status === 'pending' && (
            <div className="text-xs text-secondary">{i18nService.t(scanKey)}</div>
          )}
          {displayed.status === 'rejected' && (
            <div className="text-xs text-secondary">
              {i18nService.t('skillSubmitReviewNote')}：{displayed.reviewNote || '—'}
            </div>
          )}
          <div className="flex justify-end gap-2">
            {displayed.status === 'rejected' && (
              <button
                type="button"
                className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white"
                onClick={() => {
                  setPrevious(null);
                  setResult(null);
                  setShowForm(true);
                }}
              >
                {i18nService.t('skillSubmitAgain')}
              </button>
            )}
            <button
              type="button"
              className="rounded-lg border border-border px-3 py-1.5 text-sm text-secondary"
              onClick={onClose}
            >
              {i18nService.t('skillSubmitClose')}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {canUpdateSource && (
            <div className="space-y-1">
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input
                  type="radio"
                  checked={mode === 'update'}
                  onChange={() => setMode('update')}
                />
                {i18nService.t('skillSubmitUpdateMode')}
              </label>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input
                  type="radio"
                  checked={mode === 'new'}
                  onChange={() => setMode('new')}
                />
                {i18nService.t('skillSubmitNewMode')}
              </label>
              <p className="text-xs text-secondary">{i18nService.t('skillSubmitForkedHint')}</p>
            </div>
          )}
          <label className="block text-xs font-medium text-secondary">
            {i18nService.t('skillSubmitName')}
            <input
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground"
              value={name}
              onChange={event => setName(event.target.value)}
            />
          </label>
          <label className="block text-xs font-medium text-secondary">
            {i18nService.t('skillSubmitNameEn')}
            <input
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground"
              value={nameEn}
              onChange={event => setNameEn(event.target.value)}
            />
          </label>
          <label className="block text-xs font-medium text-secondary">
            {i18nService.t('skillSubmitDescription')}
            <textarea
              className="mt-1 min-h-[72px] w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground"
              value={description}
              onChange={event => setDescription(event.target.value)}
            />
          </label>
          <label className="block text-xs font-medium text-secondary">
            {i18nService.t('skillSubmitNote')}
            <textarea
              className="mt-1 min-h-[60px] w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground"
              value={note}
              onChange={event => setNote(event.target.value)}
            />
          </label>
          {error && <div className="text-xs text-red-500" role="alert">{error}</div>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="rounded-lg border border-border px-3 py-1.5 text-sm text-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              {i18nService.t('skillSubmitClose')}
            </button>
            <button
              type="button"
              className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"
              disabled={submitting || !name.trim()}
              onClick={() => { void handleSubmit(); }}
            >
              {i18nService.t(submitting ? 'skillSubmitSubmitting' : 'skillSubmitAction')}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};

export default SkillSubmissionModal;
