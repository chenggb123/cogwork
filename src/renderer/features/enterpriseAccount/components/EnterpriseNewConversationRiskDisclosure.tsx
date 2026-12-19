import {
  type EnterpriseNewConversationPolicy,
  EnterpriseRiskDisclosureSegmentType,
  parseEnterpriseRiskDisclosureSuffix,
  resolveEnterpriseRiskDisclosureSuffix,
} from '../../../../shared/enterpriseAccount/newConversation';
import { i18nService } from '../../../services/i18n';

interface EnterpriseNewConversationRiskDisclosureProps {
  policy?: EnterpriseNewConversationPolicy;
}

export default function EnterpriseNewConversationRiskDisclosure({
  policy,
}: EnterpriseNewConversationRiskDisclosureProps) {
  const language = i18nService.getLanguage() === 'en' ? 'en' : 'zh';
  const suffix = resolveEnterpriseRiskDisclosureSuffix(policy, language);
  const segments = parseEnterpriseRiskDisclosureSuffix(suffix);

  return (
    <p
      data-enterprise-risk-disclosure="true"
      className="mx-auto mt-2 min-h-4 max-w-full px-4 text-center text-[11px] leading-4 text-muted opacity-90"
    >
      <span>{i18nService.t('aiGeneratedDisclaimer')}</span>
      {segments.length > 0 && (
        <span aria-hidden="true">{language === 'zh' ? '。' : ' '}</span>
      )}
      {segments.length > 0 && (
        <span>
          {segments.map((segment, index) => (
            segment.type === EnterpriseRiskDisclosureSegmentType.Link ? (
              <a
                key={`${segment.url}-${index}`}
                href={segment.url}
                className="rounded-sm text-primary underline decoration-primary/35 underline-offset-2 transition-colors hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                onClick={(event) => {
                  event.preventDefault();
                  void window.electron?.shell?.openExternal(segment.url);
                }}
              >
                {segment.text}
              </a>
            ) : (
              <span key={`text-${index}`}>{segment.text}</span>
            )
          ))}
        </span>
      )}
    </p>
  );
}
