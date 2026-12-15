// import {core} from '@actions/core';
import {getState, setSecret, warning} from '@actions/core'
import {exec} from '@actions/exec'
import * as fssync from 'fs'
import {promises as fs} from 'fs'
import * as path from 'path'
import {mocked} from 'jest-mock'

import {
  authHeader,
  cleanupNpmPublish,
  setupNpmPublish,
  updateNpmrc
} from '../src/setup-npm-publish'

jest.mock('@actions/core', () => ({
  info: jest.fn(),
  warning: jest.fn(),
  saveState: jest.fn(),
  getState: jest.fn(),
  setSecret: jest.fn()
}))

jest.mock('@actions/exec', () => ({
  exec: jest.fn()
}))

const {exec: actualExec} = jest.requireActual('@actions/exec')

function escapeRegExp(item: string) {
  return item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function matchNpmrcOptions(
  values: Record<string, string>,
  npmrcContent: string
): void {
  for (const key in values) {
    const value = values[key]
    expect(npmrcContent.toString()).toMatch(
      new RegExp(`^${escapeRegExp(key)}\\s*=\\s*${escapeRegExp(value)}$`, 'm')
    )
  }
}

function negativeMatchNpmrcOptions(
  values: Record<string, string>,
  npmrcContent: string
): void {
  for (const key in values) {
    const value = values[key]
    expect(npmrcContent.toString()).not.toMatch(
      new RegExp(`^${escapeRegExp(key)}\\s*=\\s*${escapeRegExp(value)}$`, 'm')
    )
  }
}

let runnerTempDir: string | null = null
const originalDirectory = process.cwd()
const githubRepository = 'smartlyio/setup-npm-publish-action'
const OLD_ENV = process.env
beforeEach(() => {
  jest.resetAllMocks()
  runnerTempDir = fssync.mkdtempSync(
    path.join(originalDirectory, 'runner-temp')
  )
  process.chdir(runnerTempDir)
  process.env = {...OLD_ENV}
  process.env['RUNNER_TEMP'] = runnerTempDir
  process.env['GITHUB_REPOSITORY'] = githubRepository
})

afterEach(() => {
  process.chdir(originalDirectory)
  process.env = OLD_ENV
  fssync.rmSync(runnerTempDir as string, {recursive: true})
  runnerTempDir = null
})

describe('test npm-setup-publish', () => {
  describe('authHeader', () => {
    test('encodes token as basic auth header', () => {
      expect(authHeader('my-token')).toEqual(
        `basic ${Buffer.from('x-access-token:my-token').toString('base64')}`
      )
    })
  })

  describe('update npmrc', () => {
    test('Updates multiline npmrc without comments', async () => {
      const repository = path.join(runnerTempDir as string, 'repo')
      const npmrcPath = path.join(repository, '.npmrc')
      await fs.mkdir(repository, {recursive: true})
      process.chdir(repository)
      await fs.writeFile(npmrcPath, '')
      await fs.writeFile('package.json', '{}')

      const newNpmrcContent = `
registry = https://artifactor.ee/registry
# test comment
  # another comment = something
email = test@example.com # more comments
`

      const mockExec = mocked(exec)
      mockExec.mockImplementation(async (cmd, args, options) => {
        return await actualExec(cmd, args, options)
      })

      await updateNpmrc(npmrcPath, newNpmrcContent)

      const npmrcContent = (await fs.readFile(npmrcPath)).toString()
      const options: Record<string, string> = {
        registry: 'https://artifactor.ee/registry',
        email: 'test@example.com'
      }

      matchNpmrcOptions(options, npmrcContent)

      expect(npmrcContent.toString()).not.toMatch(
        new RegExp(`test comment`, 'm')
      )
      expect(npmrcContent.toString()).not.toMatch(
        new RegExp(`another comment`, 'm')
      )
      expect(npmrcContent.toString()).not.toMatch(
        new RegExp(`more comments`, 'm')
      )
    })

    test('Updates npmrc with npm config set in empty file', async () => {
      const repository = path.join(runnerTempDir as string, 'repo')
      const npmrcPath = path.join(repository, '.npmrc')
      await fs.mkdir(repository, {recursive: true})
      process.chdir(repository)
      await fs.writeFile(npmrcPath, '')
      await fs.writeFile('package.json', '{}')

      const mockExec = mocked(exec)
      mockExec.mockImplementation(async (cmd, args, options) => {
        return await actualExec(cmd, args, options)
      })

      await updateNpmrc(npmrcPath, 'registry = https://artifactor.ee/registry')

      const npmrcContent = (await fs.readFile(npmrcPath)).toString()
      const options: Record<string, string> = {
        registry: 'https://artifactor.ee/registry'
      }

      matchNpmrcOptions(options, npmrcContent)
    })

    test('Updates npmrc with npm config set in new file', async () => {
      const repository = path.join(runnerTempDir as string, 'repo')
      const npmrcPath = path.join(repository, '.npmrc')
      await fs.mkdir(repository, {recursive: true})
      process.chdir(repository)
      await fs.writeFile('package.json', '{}')

      const mockExec = mocked(exec)
      mockExec.mockImplementation(async (cmd, args, options) => {
        return await actualExec(cmd, args, options)
      })

      await updateNpmrc(npmrcPath, 'registry = https://artifactor.ee/registry')

      const npmrcContent = (await fs.readFile(npmrcPath)).toString()
      const options: Record<string, string> = {
        registry: 'https://artifactor.ee/registry'
      }

      matchNpmrcOptions(options, npmrcContent)
    })

    test('Updates npmrc with npm config set with existing content', async () => {
      const repository = path.join(runnerTempDir as string, 'repo')
      const npmrcPath = path.join(repository, '.npmrc')
      await fs.mkdir(repository, {recursive: true})
      process.chdir(repository)
      await fs.writeFile(npmrcPath, 'registry = https://artifactor.ee/registry')
      await fs.writeFile('package.json', '{}')

      const mockExec = mocked(exec)
      mockExec.mockImplementation(async (cmd, args, options) => {
        return await actualExec(cmd, args, options)
      })

      await updateNpmrc(npmrcPath, 'registry = https://artifactor.ee/registry')

      const npmrcContent = (await fs.readFile(npmrcPath)).toString()
      const options: Record<string, string> = {
        registry: 'https://artifactor.ee/registry'
      }

      matchNpmrcOptions(options, npmrcContent)
    })

    test('Manually adds always-auth', async () => {
      const repository = path.join(runnerTempDir as string, 'repo')
      const npmrcPath = path.join(repository, '.npmrc')
      await fs.mkdir(repository, {recursive: true})
      process.chdir(repository)
      await fs.writeFile(npmrcPath, '')
      await fs.writeFile('package.json', '{}')

      const mockExec = mocked(exec)
      mockExec.mockImplementation(async (cmd, args, options) => {
        return await actualExec(cmd, args, options)
      })

      await updateNpmrc(
        npmrcPath,
        'always-auth=true\n//repo/:always-auth=true\n'
      )

      expect(mockExec.mock.calls.length).toEqual(0)

      const mockWarning = mocked(warning)
      expect(mockWarning.mock.calls.length).toEqual(2)

      expect(mockWarning.mock.calls[0]).toEqual([
        'always-auth is not supported by npm config set; writing it manually to the file'
      ])
      expect(mockWarning.mock.calls[1]).toEqual([
        'always-auth is not supported by npm config set; writing it manually to the file'
      ])

      const npmrcContent = (await fs.readFile(npmrcPath)).toString()
      const options: Record<string, string> = {
        'always-auth': 'true',
        '//repo/:always-auth': 'true'
      }

      matchNpmrcOptions(options, npmrcContent)
    })

    test('Masks auth values and silences npm config set', async () => {
      const repository = path.join(runnerTempDir as string, 'repo')
      const npmrcPath = path.join(repository, '.npmrc')
      await fs.mkdir(repository, {recursive: true})
      process.chdir(repository)
      await fs.writeFile(npmrcPath, '')

      const contents = `
registry = https://artifactor.ee/registry
email = ci@example.com
always-auth = true
//artifactor.ee/registry/:_authToken = npm-secret-token
//artifactor.ee/registry/:_auth = dXNlcjpwYXNz
//artifactor.ee/registry/:_password = cGFzc3dvcmQ=
password = legacy-pass
otp = 123456
`

      await updateNpmrc(npmrcPath, contents)

      const mockSetSecret = mocked(setSecret)
      expect(mockSetSecret.mock.calls).toEqual([
        ['npm-secret-token'],
        ['dXNlcjpwYXNz'],
        ['cGFzc3dvcmQ='],
        ['legacy-pass'],
        ['123456']
      ])

      const mockExec = mocked(exec)
      for (const [, , options] of mockExec.mock.calls) {
        expect(options).toEqual(
          expect.objectContaining({cwd: repository, silent: true})
        )
      }
    })
  })

  describe('setupNpmPublish', () => {
    test('non-null token', async () => {
      const repository = path.join(runnerTempDir as string, 'repo')
      await fs.mkdir(repository, {recursive: true})
      process.chdir(repository)
      await fs.writeFile('.npmrc', '')
      await fs.writeFile('package.json', '{}')

      const email = 'user@example.com'
      const username = 'Example User'
      const githubToken = 'definitely a github token'
      const newNpmrc = 'registry = https://artifactor.ee/registry'

      await setupNpmPublish(
        email,
        username,
        githubToken,
        newNpmrc,
        '.npmrc',
        true
      )

      const mockSetSecret = mocked(setSecret)
      expect(mockSetSecret).toHaveBeenCalledWith(githubToken)
      expect(mockSetSecret).toHaveBeenCalledWith(
        Buffer.from(`x-access-token:${githubToken}`).toString('base64')
      )

      const mockExec = mocked(exec)
      expect(mockExec.mock.calls.length).toEqual(6)

      expect(mockExec.mock.calls[0]).toEqual([
        'npm',
        [
          'config',
          'set',
          '--location',
          'project',
          'registry',
          'https://artifactor.ee/registry'
        ],
        expect.objectContaining({cwd: repository, silent: true})
      ])
      expect(mockExec.mock.calls[1]).toEqual([
        'git',
        ['update-index', '--assume-unchanged', '.npmrc']
      ])
      expect(mockExec.mock.calls[2]).toEqual([
        'git',
        ['config', 'user.email', email]
      ])
      expect(mockExec.mock.calls[3]).toEqual([
        'git',
        ['config', 'user.name', username]
      ])
      expect(mockExec.mock.calls[4]).toEqual([
        'git',
        ['config', '--get', 'http.https://github.com/.extraheader'],
        expect.objectContaining({ignoreReturnCode: true, silent: true})
      ])
      expect(mockExec.mock.calls[5]).toEqual([
        'git',
        [
          'config',
          'http.https://github.com/.extraheader',
          `AUTHORIZATION: ${authHeader(githubToken)}`
        ],
        expect.objectContaining({silent: true})
      ])
    })

    test('does not add a second extraheader when actions/checkout already set one', async () => {
      const repository = path.join(runnerTempDir as string, 'repo')
      await fs.mkdir(repository, {recursive: true})
      process.chdir(repository)
      await fs.writeFile('.npmrc', '')

      const mockExec = mocked(exec)
      // `git config --get` exits 0 when the header exists in any config scope
      mockExec.mockResolvedValue(0)

      const githubToken = 'definitely a github token'
      await setupNpmPublish(
        'user@example.com',
        'Example User',
        githubToken,
        null,
        '.npmrc',
        true
      )

      const mockSetSecret = mocked(setSecret)
      expect(mockSetSecret).toHaveBeenCalledWith(githubToken)
      expect(mockSetSecret).toHaveBeenCalledWith(
        Buffer.from(`x-access-token:${githubToken}`).toString('base64')
      )

      const getCall = mockExec.mock.calls.find(
        ([, args]) =>
          args?.[0] === 'config' &&
          args?.[1] === '--get' &&
          args?.[2] === 'http.https://github.com/.extraheader'
      )
      expect(getCall?.[2]).toEqual(
        expect.objectContaining({ignoreReturnCode: true, silent: true})
      )

      const configKeys = mockExec.mock.calls
        .filter(([, args]) => args?.[0] === 'config' && args?.[1] !== '--get')
        .map(([, args]) => args?.[1])
      expect(configKeys).toEqual(['user.email', 'user.name'])
    })

    test('null npm token', async () => {
      const repository = path.join(runnerTempDir as string, 'repo')
      await fs.mkdir(repository, {recursive: true})
      process.chdir(repository)
      await fs.writeFile('.npmrc', '')

      const email = 'user@example.com'
      const username = 'Example User'
      const githubToken = 'definitely a github token'
      const newNpmrc = null

      await setupNpmPublish(
        email,
        username,
        githubToken,
        newNpmrc,
        '.npmrc',
        true
      )

      const mockExec = mocked(exec)
      expect(mockExec.mock.calls.length).toEqual(5)

      expect(mockExec.mock.calls[0]).toEqual([
        'git',
        ['update-index', '--assume-unchanged', '.npmrc']
      ])
      expect(mockExec.mock.calls[1]).toEqual([
        'git',
        ['config', 'user.email', email]
      ])
      expect(mockExec.mock.calls[2]).toEqual([
        'git',
        ['config', 'user.name', username]
      ])
      expect(mockExec.mock.calls[3]).toEqual([
        'git',
        ['config', '--get', 'http.https://github.com/.extraheader'],
        expect.objectContaining({ignoreReturnCode: true, silent: true})
      ])
      expect(mockExec.mock.calls[4]).toEqual([
        'git',
        [
          'config',
          'http.https://github.com/.extraheader',
          `AUTHORIZATION: ${authHeader(githubToken)}`
        ],
        expect.objectContaining({silent: true})
      ])
    })

    test('null github token', async () => {
      const repository = path.join(runnerTempDir as string, 'repo')
      await fs.mkdir(repository, {recursive: true})
      process.chdir(repository)
      await fs.writeFile('.npmrc', '')

      const email = 'user@example.com'
      const username = 'Example User'
      const githubToken = null
      const newNpmrc = 'registry = https://artifactor.ee/registry'

      await setupNpmPublish(
        email,
        username,
        githubToken,
        newNpmrc,
        '.npmrc',
        true
      )

      const mockExec = mocked(exec)
      expect(mockExec.mock.calls.length).toEqual(2)

      expect(mockExec.mock.calls[0]).toEqual([
        'npm',
        [
          'config',
          'set',
          '--location',
          'project',
          'registry',
          'https://artifactor.ee/registry'
        ],
        expect.objectContaining({cwd: repository, silent: true})
      ])
      expect(mockExec.mock.calls[1]).toEqual([
        'git',
        ['update-index', '--assume-unchanged', '.npmrc']
      ])
    })

    test('non-existing .npmrc file', async () => {
      const repository = path.join(runnerTempDir as string, 'repo')
      await fs.mkdir(repository, {recursive: true})
      process.chdir(repository)

      const email = 'user@example.com'
      const username = 'Example User'
      const githubToken = null
      const newNpmrc = 'email = somename@example.com'

      await setupNpmPublish(
        email,
        username,
        githubToken,
        newNpmrc,
        '.npmrc',
        false
      )

      const mockExec = mocked(exec)
      expect(mockExec.mock.calls.length).toEqual(1)
      expect(mockExec.mock.calls[0]).toEqual([
        'npm',
        [
          'config',
          'set',
          '--location',
          'project',
          'email',
          'somename@example.com'
        ],
        expect.objectContaining({cwd: repository, silent: true})
      ])
    })

    test('non-root npmrc', async () => {
      const repository = path.join(runnerTempDir as string, 'repo')
      const directory = `testdir`
      const npmrcPath = path.join(directory, `.npmrc`)
      const npmrcDirectory = path.resolve(path.join(repository, directory))
      await fs.mkdir(repository, {recursive: true})
      process.chdir(repository)
      await fs.mkdir(directory, {recursive: true})
      await fs.writeFile(npmrcPath, '')

      const email = 'user@example.com'
      const username = 'Example User'
      const githubToken = 'definitely a github token'
      const newNpmrc = 'registry = https://artifactor.ee/registry'

      await setupNpmPublish(
        email,
        username,
        githubToken,
        newNpmrc,
        npmrcPath,
        true
      )

      const mockExec = mocked(exec)
      expect(mockExec.mock.calls.length).toEqual(6)

      expect(mockExec.mock.calls[0]).toEqual([
        'npm',
        [
          'config',
          'set',
          '--location',
          'project',
          'registry',
          'https://artifactor.ee/registry'
        ],
        expect.objectContaining({cwd: npmrcDirectory, silent: true})
      ])
      expect(mockExec.mock.calls[1]).toEqual([
        'git',
        ['update-index', '--assume-unchanged', npmrcPath]
      ])
      expect(mockExec.mock.calls[2]).toEqual([
        'git',
        ['config', 'user.email', email]
      ])
      expect(mockExec.mock.calls[3]).toEqual([
        'git',
        ['config', 'user.name', username]
      ])
      expect(mockExec.mock.calls[4]).toEqual([
        'git',
        ['config', '--get', 'http.https://github.com/.extraheader'],
        expect.objectContaining({ignoreReturnCode: true, silent: true})
      ])
      expect(mockExec.mock.calls[5]).toEqual([
        'git',
        [
          'config',
          'http.https://github.com/.extraheader',
          `AUTHORIZATION: ${authHeader(githubToken)}`
        ],
        expect.objectContaining({silent: true})
      ])
    })
  })

  describe('cleanupNpmPublish', () => {
    test('with github token', async () => {
      await fs.writeFile('.npmrc', '')

      await cleanupNpmPublish('.npmrc', false)

      const mockGetState = mocked(getState)
      const mockExec = mocked(exec)

      expect(mockGetState.mock.calls.length).toEqual(1)
      expect(mockExec.mock.calls.length).toEqual(7)

      expect(mockExec.mock.calls[0]).toEqual([
        'git',
        ['rev-parse', '--is-inside-work-tree']
      ])
      expect(mockExec.mock.calls[1]).toEqual([
        'git',
        ['config', '--unset', 'http.https://github.com/.extraheader'],
        expect.objectContaining({ignoreReturnCode: true, silent: true})
      ])
      expect(mockExec.mock.calls[2]).toEqual([
        'git',
        ['config', '--unset', 'user.email'],
        expect.objectContaining({ignoreReturnCode: true, silent: true})
      ])
      expect(mockExec.mock.calls[3]).toEqual([
        'git',
        ['config', '--unset', 'user.name'],
        expect.objectContaining({ignoreReturnCode: true, silent: true})
      ])
      expect(mockExec.mock.calls[4]).toEqual(['shred', ['-zf', '.npmrc']])
      expect(mockExec.mock.calls[5]).toEqual([
        'git',
        ['update-index', '--no-assume-unchanged', '.npmrc']
      ])
      expect(mockExec.mock.calls[6]).toEqual([
        'git',
        ['checkout', '--', '.npmrc']
      ])
    })

    test('without github token', async () => {
      const mockGetState = mocked(getState)
      mockGetState.mockReturnValue('true')
      await fs.writeFile('.npmrc', '')

      await cleanupNpmPublish('.npmrc', false)

      const mockExec = mocked(exec)

      expect(mockGetState.mock.calls.length).toEqual(1)
      expect(mockExec.mock.calls.length).toEqual(4)

      expect(mockExec.mock.calls[0]).toEqual([
        'git',
        ['rev-parse', '--is-inside-work-tree']
      ])
      expect(mockExec.mock.calls[1]).toEqual(['shred', ['-zf', '.npmrc']])
      expect(mockExec.mock.calls[2]).toEqual([
        'git',
        ['update-index', '--no-assume-unchanged', '.npmrc']
      ])
      expect(mockExec.mock.calls[3]).toEqual([
        'git',
        ['checkout', '--', '.npmrc']
      ])
    })

    test('non-root npmrc', async () => {
      const mockGetState = mocked(getState)
      mockGetState.mockReturnValue('true')
      const npmrcPath = 'testdir/.npmrc'
      await fs.mkdir('testdir', {recursive: true})
      await fs.writeFile(npmrcPath, '')

      await cleanupNpmPublish(npmrcPath, false)

      const mockExec = mocked(exec)

      expect(mockGetState.mock.calls.length).toEqual(1)
      expect(mockExec.mock.calls.length).toEqual(4)

      expect(mockExec.mock.calls[0]).toEqual([
        'git',
        ['rev-parse', '--is-inside-work-tree']
      ])
      expect(mockExec.mock.calls[1]).toEqual(['shred', ['-zf', npmrcPath]])
      expect(mockExec.mock.calls[2]).toEqual([
        'git',
        ['update-index', '--no-assume-unchanged', npmrcPath]
      ])
      expect(mockExec.mock.calls[3]).toEqual([
        'git',
        ['checkout', '--', npmrcPath]
      ])
    })

    test('without .npmrc', async () => {
      const mockGetState = mocked(getState)
      mockGetState.mockReturnValue('true')
      await fs.writeFile('.npmrc', '')

      await cleanupNpmPublish('.npmrc', true)

      const mockExec = mocked(exec)

      expect(mockGetState.mock.calls.length).toEqual(1)
      expect(mockExec.mock.calls.length).toEqual(2)

      expect(mockExec.mock.calls[0]).toEqual([
        'git',
        ['rev-parse', '--is-inside-work-tree']
      ])
      expect(mockExec.mock.calls[1]).toEqual(['shred', ['-zfu', '.npmrc']])
    })

    test('skips shred and cleans git config when excluded .npmrc is missing', async () => {
      await cleanupNpmPublish('.npmrc', true)

      const mockExec = mocked(exec)
      expect(mockExec.mock.calls).toEqual([
        ['git', ['rev-parse', '--is-inside-work-tree']],
        [
          'git',
          ['config', '--unset', 'http.https://github.com/.extraheader'],
          expect.objectContaining({ignoreReturnCode: true, silent: true})
        ],
        [
          'git',
          ['config', '--unset', 'user.email'],
          expect.objectContaining({ignoreReturnCode: true, silent: true})
        ],
        [
          'git',
          ['config', '--unset', 'user.name'],
          expect.objectContaining({ignoreReturnCode: true, silent: true})
        ]
      ])
    })

    test('skips shred, cleans git config, and restores tracked .npmrc when missing', async () => {
      await cleanupNpmPublish('.npmrc', false)

      const mockExec = mocked(exec)
      expect(mockExec.mock.calls).toEqual([
        ['git', ['rev-parse', '--is-inside-work-tree']],
        [
          'git',
          ['config', '--unset', 'http.https://github.com/.extraheader'],
          expect.objectContaining({ignoreReturnCode: true, silent: true})
        ],
        [
          'git',
          ['config', '--unset', 'user.email'],
          expect.objectContaining({ignoreReturnCode: true, silent: true})
        ],
        [
          'git',
          ['config', '--unset', 'user.name'],
          expect.objectContaining({ignoreReturnCode: true, silent: true})
        ],
        ['git', ['update-index', '--no-assume-unchanged', '.npmrc']],
        ['git', ['checkout', '--', '.npmrc']]
      ])
    })

    test('unsets git config before failing when shred fails', async () => {
      await fs.writeFile('.npmrc', '')

      const mockExec = mocked(exec)
      mockExec.mockImplementation(async cmd => {
        if (cmd === 'shred') {
          throw new Error('shred failed')
        }
        return 0
      })

      await expect(cleanupNpmPublish('.npmrc', true)).rejects.toThrow(
        'shred failed'
      )

      expect(mockExec.mock.calls).toContainEqual([
        'git',
        ['config', '--unset', 'http.https://github.com/.extraheader'],
        expect.objectContaining({ignoreReturnCode: true, silent: true})
      ])
    })

    test('still shreds .npmrc when git config cleanup throws', async () => {
      await fs.writeFile('.npmrc', '')

      const mockExec = mocked(exec)
      mockExec.mockImplementation(async (cmd, args) => {
        if (cmd === 'git' && args?.[0] === 'config') {
          throw new Error('git config failed')
        }
        return 0
      })

      await expect(cleanupNpmPublish('.npmrc', true)).rejects.toThrow(
        'git config failed'
      )

      expect(mockExec.mock.calls).toContainEqual(['shred', ['-zfu', '.npmrc']])
    })

    test('removes git extraheader in real git repo when .npmrc is missing and user config already unset', async () => {
      const repository = path.join(runnerTempDir as string, 'repo')
      await fs.mkdir(repository, {recursive: true})
      process.chdir(repository)

      const mockExec = mocked(exec)
      mockExec.mockImplementation(async (cmd, args, options) => {
        return await actualExec(cmd, args, options)
      })

      await actualExec('git', ['init'], {silent: true})
      await actualExec('git', ['config', 'user.email', 'init@example.com'], {
        silent: true
      })
      await actualExec('git', ['config', 'user.name', 'Init User'], {
        silent: true
      })
      await fs.writeFile('.npmrc', 'registry = https://registry.npmjs.org/\n')
      await actualExec('git', ['add', '.npmrc'], {silent: true})
      await actualExec('git', ['commit', '-m', 'add npmrc'], {silent: true})

      await setupNpmPublish(
        'bot@example.com',
        'Bot User',
        'secret-gh-token',
        null,
        '.npmrc',
        true
      )

      // Simulate intermediate step deleting .npmrc and unsetting user.email/user.name
      await fs.unlink('.npmrc')
      await actualExec('git', ['config', '--unset', 'user.email'], {
        silent: true
      })
      await actualExec('git', ['config', '--unset', 'user.name'], {
        silent: true
      })

      await cleanupNpmPublish('.npmrc', false)

      const headerExitCode = await actualExec(
        'git',
        ['config', '--get', 'http.https://github.com/.extraheader'],
        {ignoreReturnCode: true, silent: true}
      )
      expect(headerExitCode).not.toEqual(0)

      const restoredNpmrc = await fs.readFile('.npmrc', 'utf-8')
      expect(restoredNpmrc).toEqual('registry = https://registry.npmjs.org/\n')
    })
  })
})
