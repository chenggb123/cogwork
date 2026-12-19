import React, { useMemo } from 'react';
import { useSelector } from 'react-redux';

import { i18nService } from '../../services/i18n';
import type { RootState } from '../../store';
import { getAccountMenuDisplayName } from '../accountMenuState';
import HomeSkinEmblem from '../skin/HomeSkinEmblem';

const HOME_HEADLINE_FONT_FAMILY = '"Manrope", "Noto Sans SC", "PingFang SC", "Microsoft YaHei UI", sans-serif';

interface DesktopHomeStarterProps {
  titleOverride?: string;
  subtitleOverride?: string;
}

const getGreetingKey = (hour: number): string => {
  if (hour < 6) return 'coworkGreetingLateNight';
  if (hour < 12) return 'coworkGreetingMorning';
  if (hour < 18) return 'coworkGreetingAfternoon';
  return 'coworkGreetingEvening';
};

const DesktopHomeStarter: React.FC<DesktopHomeStarterProps> = ({
  titleOverride,
  subtitleOverride,
}) => {
  const user = useSelector((state: RootState) => state.auth.user);
  const profileSummary = useSelector((state: RootState) => state.auth.profileSummary);

  const accountName = getAccountMenuDisplayName({
    fallback: '',
    profileNickname: profileSummary?.nickname,
    userNickname: user?.nickname,
    userDisplayName: user?.displayName,
    userName: user?.name,
    userPhone: user?.phone,
  });

  const greeting = useMemo(() => {
    const greetingText = i18nService.t(getGreetingKey(new Date().getHours()));
    return accountName
      ? i18nService
        .t('desktopHomeGreetingPattern')
        .replace('{greeting}', greetingText)
        .replace('{name}', accountName)
      : greetingText;
  }, [accountName]);

  return (
    <div
      data-desktop-home-starter="true"
      className="flex w-full flex-col items-center text-center"
    >
      <HomeSkinEmblem
        className="h-[52px] w-[52px] select-none object-contain"
      />
      <h2 className="mt-[18px] max-w-[760px] text-balance text-[30px] font-semibold leading-[1.18] tracking-[-0.045em] text-foreground">
        <span
          style={{
            fontFamily: HOME_HEADLINE_FONT_FAMILY,
            fontFeatureSettings: '"palt" 1',
          }}
        >
        {titleOverride || greeting}
        </span>
      </h2>
      <p className="mx-auto mt-2.5 max-w-[760px] text-[13px] leading-[1.65] text-secondary">
        {subtitleOverride || i18nService.t('desktopHomeCapability')}
      </p>
    </div>
  );
};

export default DesktopHomeStarter;
