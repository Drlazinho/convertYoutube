const { app, BrowserWindow, ipcMain, dialog, protocol, shell, net } = require('electron')
const { autoUpdater } = require('electron-updater')
const path = require('path')
const os = require('os')
const fs = require('fs')
const { pathToFileURL } = require('url')
const { create } = require('youtube-dl-exec')
const crypto = require('crypto')

const ALLOWED_MEDIA_EXTENSIONS = new Set(['.mp3', '.mp4', '.m4a', '.wav', '.ogg', '.webm', '.flac', '.aac'])

function isSafeHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

const isWin = os.platform() === 'win32'
const ytdlpBinary = isWin ? 'yt-dlp.exe' : 'yt-dlp'
const ffmpegBinary = isWin ? 'ffmpeg.exe' : 'ffmpeg'

const ytdlpPath = app.isPackaged
  ? path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'youtube-dl-exec', 'bin', ytdlpBinary)
  : path.join(__dirname, '../node_modules/youtube-dl-exec/bin', ytdlpBinary)

const youtubedl = create(ytdlpPath)

const ffmpegPath = app.isPackaged
  ? path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'ffmpeg-static', ffmpegBinary)
  : require('ffmpeg-static')
const serve = require('electron-serve').default || require('electron-serve')

const loadURL = serve({ directory: path.join(__dirname, '../out') })

// Settings management
const configPath = path.join(app.getPath('userData'), 'config.json')
function readConfig() {
  const defaults = { defaultDirectory: '', autoSave: false, searchLimit: 20 }
  try {
    if (fs.existsSync(configPath)) {
      return { ...defaults, ...JSON.parse(fs.readFileSync(configPath, 'utf-8')) }
    }
  } catch (e) { console.error('Error reading config', e) }
  return defaults
}
function writeConfig(config) {
  try {
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2))
  } catch (e) { console.error('Error writing config', e) }
}

let mainWindow
const activeDownloads = new Map() // jobId -> subprocess

// Deep Link Protocol Registration
const PROTOCOL = 'converttube';
if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])])
  }
} else {
  app.setAsDefaultProtocolClient(PROTOCOL)
}

const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, commandLine) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
      const url = commandLine.find(arg => arg.startsWith(`${PROTOCOL}://`))
      if (url) mainWindow.webContents.send('auth-callback', url)
    }
  })
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1024,
    height: 768,
    minWidth: 800,
    minHeight: 600,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#08080a',
      symbolColor: '#ffffff',
      height: 32
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
    },
    icon: path.join(__dirname, '../build/icon.png'),
    backgroundColor: '#08080a',
  })

  mainWindow.on('close', (e) => {
    if (activeDownloads.size > 0) {
      const choice = dialog.showMessageBoxSync(mainWindow, {
        type: 'question',
        buttons: ['Interromper e Sair', 'Aguardar'],
        title: 'Aviso de Download',
        message: `Você tem ${activeDownloads.size} download(s) em andamento.\n\nSe sair agora, eles serão interrompidos e perdidos. Deseja fechar o ConvertTube mesmo assim?`,
        defaultId: 1,
        cancelId: 1
      })

      if (choice === 1) {
        e.preventDefault() // Wait
      } else {
        // Interrupt and Exit
        for (const subprocess of activeDownloads.values()) {
          try {
            subprocess.kill()
          } catch { }
        }
      }
    }
  })

  const isDev = process.env.NODE_ENV === 'development'
  if (isDev) {
    mainWindow.loadURL('http://localhost:3000')
    mainWindow.webContents.openDevTools()
  } else {
    loadURL(mainWindow)
  }
}

app.on('open-url', (event, url) => {
  if (url.startsWith(`${PROTOCOL}://`)) {
    event.preventDefault();
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      mainWindow.webContents.send('auth-callback', url);
    }
  }
});

app.whenReady().then(() => {
  ipcMain.handle('open-external', (_, url) => {
    if (!isSafeHttpUrl(url)) {
      return { success: false, error: 'URL não permitida.' }
    }
    return shell.openExternal(url)
  });

  // Auto-Updater Configuration
  autoUpdater.autoDownload = false;
  
  if (app.isPackaged) {
    autoUpdater.checkForUpdates();
  }

  autoUpdater.on('update-available', (info) => {
    dialog.showMessageBox({
      type: 'info',
      title: 'Atualização Disponível',
      message: `A versão ${info.version} do ConvertTube está disponível. Deseja baixar agora?`,
      buttons: ['Baixar Atualização', 'Lembrar Mais Tarde'],
      defaultId: 0,
      cancelId: 1
    }).then(result => {
      if (result.response === 0) {
        autoUpdater.downloadUpdate();
      }
    });
  });

  autoUpdater.on('update-downloaded', () => {
    dialog.showMessageBox({
      type: 'info',
      title: 'Atualização Pronta',
      message: 'A atualização foi baixada com sucesso. Deseja reiniciar o aplicativo para aplicar as mudanças agora?',
      buttons: ['Reiniciar Agora', 'Mais Tarde'],
      defaultId: 0,
      cancelId: 1
    }).then(result => {
      if (result.response === 0) {
        autoUpdater.quitAndInstall();
      }
    });
  });

  autoUpdater.on('error', (err) => {
    console.error('Erro na atualização:', err);
  });
  
  // Register custom protocol for playing local media files safely
  protocol.handle('local-media', (request) => {
    try {
      const rawPath = request.url.replace(/^local-media:\/\//, '')
      const decodedPath = path.resolve(decodeURIComponent(rawPath))
      const ext = path.extname(decodedPath).toLowerCase()
      if (!ALLOWED_MEDIA_EXTENSIONS.has(ext) || !fs.existsSync(decodedPath)) {
        return new Response('Forbidden', { status: 403 })
      }
      return net.fetch(pathToFileURL(decodedPath).toString())
    } catch (error) {
      console.error('Error handling local-media protocol:', error)
      return new Response('Bad Request', { status: 400 })
    }
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// IPC Handlers
ipcMain.handle('get-settings', () => {
  return readConfig()
})

ipcMain.handle('save-settings', (event, newConfig) => {
  writeConfig(newConfig)
  return { success: true }
})

ipcMain.handle('choose-directory', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory']
  })
  if (!canceled && filePaths.length > 0) {
    return filePaths[0]
  }
  return null
})

ipcMain.handle('search-youtube', async (event, query) => {
  try {
    const config = readConfig()
    const limit = config.searchLimit || 20
    const searchUrl = `ytsearch${limit}:${query}`
    const info = await youtubedl(searchUrl, {
      dumpSingleJson: true,
      noWarnings: true,
      callHome: false,
      noCheckCertificates: true,
      preferFreeFormats: true,
      flatPlaylist: true,
    })

    // yt-dlp returns an object with an 'entries' array for searches
    if (info && info.entries) {
      const results = info.entries.map(entry => {
        const seconds = entry.duration || 0
        const m = Math.floor(seconds / 60).toString().padStart(2, '0')
        const s = (seconds % 60).toString().padStart(2, '0')
        let duration = `${m}:${s}`
        if (seconds >= 3600) {
          const h = Math.floor(seconds / 3600).toString().padStart(2, '0')
          const mm = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0')
          duration = `${h}:${mm}:${s}`
        }

        return {
          id: entry.id,
          title: entry.title,
          channel: entry.uploader || entry.channel,
          thumbnail: (entry.thumbnails && entry.thumbnails.length > 0) ? entry.thumbnails[entry.thumbnails.length - 1].url : '',
          duration,
          url: entry.webpage_url || `https://www.youtube.com/watch?v=${entry.id}`
        }
      })
      return { success: true, results }
    }
    return { success: false, error: 'Nenhum resultado encontrado.' }
  } catch (error) {
    console.error('Error searching info:', error)
    return { success: false, error: error.message }
  }
})

ipcMain.handle('get-stream-url', async (event, url) => {
  try {
    const info = await youtubedl(url, {
      getUrl: true,
      format: 'bestaudio',
      noWarnings: true,
      callHome: false,
      noCheckCertificates: true,
      preferFreeFormats: true,


    })

    // getUrl actually just returns the string directly if dumpSingleJson is not used, 
    // but youtube-dl-exec's default returns a string when returning output like -g
    return { success: true, url: typeof info === 'string' ? info.trim() : info.url }
  } catch (error) {
    console.error('Error fetching stream url:', error)
    return { success: false, error: error.message }
  }
})

ipcMain.handle('get-info', async (event, url) => {
  try {
    const info = await youtubedl(url, {
      dumpSingleJson: true,
      noWarnings: true,
      callHome: false,
      noCheckCertificates: true,
      preferFreeFormats: true,

      noPlaylist: true,

    })

    const seconds = info.duration
    const m = Math.floor(seconds / 60).toString().padStart(2, '0')
    const s = (seconds % 60).toString().padStart(2, '0')
    let duration = `${m}:${s}`
    if (seconds >= 3600) {
      const h = Math.floor(seconds / 3600).toString().padStart(2, '0')
      const mm = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0')
      duration = `${h}:${mm}:${s}`
    }

    return {
      success: true,
      info: {
        id: info.id,
        title: info.title,
        channel: info.uploader,
        thumbnail: info.thumbnail,
        duration,
      }
    }
  } catch (error) {
    console.error('Error fetching info:', error)
    return { success: false, error: error.message }
  }
})

ipcMain.handle('open-preview-window', (event, url) => {
  if (!isSafeHttpUrl(url)) {
    return { success: false, error: 'URL não permitida.' }
  }
  const previewWin = new BrowserWindow({
    width: 850,
    height: 500,
    autoHideMenuBar: true,
    title: "Prévia - ConvertTube",
    backgroundColor: '#000000',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  })
  previewWin.loadURL(url)
  return { success: true }
})

ipcMain.handle('show-in-folder', async (event, filePath) => {
  if (fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath)
    return { success: true }
  }
  return { success: false, error: 'Arquivo não encontrado' }
})

ipcMain.handle('start-conversion', async (event, { url, quality, title, type = 'audio' }) => {
  const jobId = crypto.randomUUID()
  const safeTitle = (title || 'youtube_download').replace(/[<>:"\/\\|?*\x00-\x1F]/g, '').trim()

  const isVideo = type === 'video'
  const ext = isVideo ? 'mp4' : 'mp3'
  const config = readConfig()
  let finalPath = ''

  if (config.autoSave && config.defaultDirectory) {
    finalPath = path.join(config.defaultDirectory, `${safeTitle}.${ext}`)
  } else {
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: isVideo ? 'Salvar Vídeo' : 'Salvar Áudio',
      defaultPath: path.join(config.defaultDirectory || app.getPath('downloads'), `${safeTitle}.${ext}`),
      filters: isVideo ? [{ name: 'Vídeo MP4', extensions: ['mp4'] }] : [{ name: 'Áudio MP3', extensions: ['mp3'] }]
    })

    if (canceled || !filePath) {
      return { success: false, error: 'Download cancelado pelo usuário.' }
    }
    finalPath = filePath
  }

  processJob(jobId, url, quality, finalPath, type).catch(err => {
    console.error('Job background error:', err)
    mainWindow.webContents.send(`progress-${jobId}`, { status: 'error', error: err.message })
  })

  return { success: true, jobId }
})

async function processJob(jobId, url, quality, finalPath, type) {
  try {
    mainWindow.webContents.send(`progress-${jobId}`, { status: 'starting' })

    mainWindow.webContents.send(`progress-${jobId}`, { status: 'downloading', percent: 0 })

    let execOptions = {
      output: finalPath,
      ffmpegLocation: ffmpegPath,
      noWarnings: true,
      callHome: false,
      noCheckCertificates: true,
      preferFreeFormats: true,

      noPlaylist: true,

      embedMetadata: true,
      embedThumbnail: true,
      convertThumbnails: 'jpg',
    }

    if (type === 'video') {
      const res = quality || '1080';
      execOptions.format = `bestvideo[vcodec^=avc][height<=${res}]+bestaudio[acodec^=mp4a]/best[vcodec^=avc]/best`;
      execOptions.mergeOutputFormat = 'mp4';
    } else {
      const bitrate = quality === '192' ? '192' : '320'
      execOptions.extractAudio = true
      execOptions.audioFormat = 'mp3'
      execOptions.audioQuality = bitrate === '320' ? 0 : 5
    }

    const subprocess = youtubedl.exec(url, execOptions)
    activeDownloads.set(jobId, subprocess)

    if (subprocess.stdout) {
      subprocess.stdout.on('data', (data) => {
        const text = data.toString()
        const match = text.match(/\[download\]\s+([\d\.]+)\%\s+of\s+~?([\d\.\w]+)\s+at\s+([\d\.\w\/]+)\s+ETA\s+([\d:]+)/)
        if (match) {
          const [, percent, size, speed, eta] = match
          mainWindow.webContents.send(`progress-${jobId}`, {
            status: 'downloading',
            percent: parseFloat(percent),
            totalSize: size,
            speed,
            eta
          })
        } else if (text.includes('Extracting audio') || text.includes('Destination:') && text.includes('.mp3')) {
          mainWindow.webContents.send(`progress-${jobId}`, {
            status: 'processing',
            percent: 100
          })
        }
      })
    }

    await subprocess

    mainWindow.webContents.send(`progress-${jobId}`, {
      status: 'done',
      percent: 100,
      filePath: finalPath
    })

  } catch (error) {
    console.error('Process Job Error:', error)
    mainWindow.webContents.send(`progress-${jobId}`, { status: 'error', error: error.message || 'Erro na conversão' })
  } finally {
    activeDownloads.delete(jobId)
  }
}
