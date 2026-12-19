import { describe, expect, test } from 'vitest';

import {
  classifyWorkingDirectoryRisk,
  WorkingDirectoryRiskCode,
  WorkingDirectoryRiskLevel,
} from './workingDirectoryRisk';

describe('working directory risk classification', () => {
  test('blocks filesystem roots without flagging normal project folders', () => {
    expect(classifyWorkingDirectoryRisk('/', 'linux')).toEqual({
      level: WorkingDirectoryRiskLevel.Blocked,
      code: WorkingDirectoryRiskCode.FilesystemRoot,
    });
    expect(classifyWorkingDirectoryRisk('C:\\', 'win32')).toEqual({
      level: WorkingDirectoryRiskLevel.Blocked,
      code: WorkingDirectoryRiskCode.FilesystemRoot,
    });
    expect(classifyWorkingDirectoryRisk('D:/work/cogwork', 'win32')).toEqual({
      level: WorkingDirectoryRiskLevel.Normal,
      code: WorkingDirectoryRiskCode.Normal,
    });
    expect(classifyWorkingDirectoryRisk('/Users/alice/projects/web', 'darwin')).toEqual({
      level: WorkingDirectoryRiskLevel.Normal,
      code: WorkingDirectoryRiskCode.Normal,
    });
  });

  test('warns before using home, personal or sensitive roots as a workspace', () => {
    expect(classifyWorkingDirectoryRisk('C:\\Users\\alice', 'win32')).toEqual({
      level: WorkingDirectoryRiskLevel.Warning,
      code: WorkingDirectoryRiskCode.HomeDirectory,
    });
    expect(classifyWorkingDirectoryRisk('/home/alice/', 'linux')).toEqual({
      level: WorkingDirectoryRiskLevel.Warning,
      code: WorkingDirectoryRiskCode.HomeDirectory,
    });
    expect(classifyWorkingDirectoryRisk('C:\\Users\\alice\\Downloads', 'win32')).toEqual({
      level: WorkingDirectoryRiskLevel.Warning,
      code: WorkingDirectoryRiskCode.PersonalFolder,
    });
    expect(classifyWorkingDirectoryRisk('/Users/alice/Documents', 'darwin')).toEqual({
      level: WorkingDirectoryRiskLevel.Warning,
      code: WorkingDirectoryRiskCode.PersonalFolder,
    });
    expect(classifyWorkingDirectoryRisk('/Users/alice/.ssh', 'darwin')).toEqual({
      level: WorkingDirectoryRiskLevel.Warning,
      code: WorkingDirectoryRiskCode.SensitiveFolder,
    });
  });

  test('warns for operating-system paths and cautions for network shares', () => {
    expect(classifyWorkingDirectoryRisk('C:\\Windows\\System32', 'win32')).toEqual({
      level: WorkingDirectoryRiskLevel.Warning,
      code: WorkingDirectoryRiskCode.SystemFolder,
    });
    expect(classifyWorkingDirectoryRisk('/etc', 'linux')).toEqual({
      level: WorkingDirectoryRiskLevel.Warning,
      code: WorkingDirectoryRiskCode.SystemFolder,
    });
    expect(classifyWorkingDirectoryRisk('\\\\fileserver\\shared', 'win32')).toEqual({
      level: WorkingDirectoryRiskLevel.Caution,
      code: WorkingDirectoryRiskCode.NetworkShare,
    });
  });

  test('treats an unset directory as neutral', () => {
    expect(classifyWorkingDirectoryRisk('   ', 'win32')).toEqual({
      level: WorkingDirectoryRiskLevel.Normal,
      code: WorkingDirectoryRiskCode.Unset,
    });
  });
});
