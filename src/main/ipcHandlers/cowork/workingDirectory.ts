import { CoworkIpcChannel } from '../../../shared/cowork/constants';
import {
  checkCoworkWorkingDirectory,
  type CoworkWorkingDirectoryCheck,
  CoworkWorkingDirectoryIssue,
  getDefaultCoworkProjectDirectory,
} from '../../libs/coworkWorkingDirectory';

interface IpcMainLike {
  handle(
    channel: string,
    listener: (event: unknown, directory: unknown) => unknown,
  ): void;
}

export interface CoworkWorkingDirectoryHandlerDeps {
  ipc: IpcMainLike;
  checkDirectory?: (directory: string) => CoworkWorkingDirectoryCheck;
}

export function registerCoworkWorkingDirectoryHandlers(
  deps: CoworkWorkingDirectoryHandlerDeps,
): void {
  const checkDirectory = deps.checkDirectory ?? ((directory: string) => (
    checkCoworkWorkingDirectory(directory, {
      recreatableDirectories: [getDefaultCoworkProjectDirectory()],
    })
  ));
  deps.ipc.handle(
    CoworkIpcChannel.CheckWorkingDirectory,
    (_event, rawDirectory): CoworkWorkingDirectoryCheck => {
      const directory = typeof rawDirectory === 'string' ? rawDirectory.trim() : '';
      if (!directory || directory.length > 4_096) {
        return {
          ok: false,
          issue: CoworkWorkingDirectoryIssue.Missing,
          directory,
        };
      }
      try {
        return checkDirectory(directory);
      } catch {
        return {
          ok: false,
          issue: CoworkWorkingDirectoryIssue.Unreadable,
          directory,
        };
      }
    },
  );
}
