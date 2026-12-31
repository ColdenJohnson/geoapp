jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: jest.fn(),
  SaveFormat: { JPEG: 'jpeg' },
}));

jest.mock('expo-file-system', () => ({
  deleteAsync: jest.fn(async () => {}),
}));

const mockPutFile = jest.fn();
const mockGetDownloadURL = jest.fn();
const mockRef = jest.fn(() => ({
  putFile: mockPutFile,
  getDownloadURL: mockGetDownloadURL,
}));

jest.mock('@react-native-firebase/storage', () => {
  return jest.fn(() => ({
    ref: mockRef,
  }));
});

const ImageManipulator = require('expo-image-manipulator');
const FileSystem = require('expo-file-system');
const storage = require('@react-native-firebase/storage');
const uploadHelpers = require('../uploadHelpers');

describe('upload helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetDownloadURL.mockResolvedValue('https://download');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('compressImage resizes and returns new uri', async () => {
    ImageManipulator.manipulateAsync.mockResolvedValue({ uri: 'file://compressed.jpg' });

    const result = await uploadHelpers.compressImage('file://original.jpg', { width: 512, compress: 0.2 });

    expect(ImageManipulator.manipulateAsync).toHaveBeenCalledWith(
      'file://original.jpg',
      [{ resize: { width: 512 } }],
      { compress: 0.2, format: ImageManipulator.SaveFormat.JPEG }
    );
    expect(result).toBe('file://compressed.jpg');
  });

  it('uploadImage compresses, uploads, and returns download URL', async () => {
    ImageManipulator.manipulateAsync.mockResolvedValue({ uri: 'file://compressed.jpg' });

    jest.spyOn(Date, 'now').mockReturnValue(111);

    const url = await uploadHelpers.uploadImage('file://photo.jpg');

    expect(ImageManipulator.manipulateAsync).toHaveBeenCalledWith(
      'file://photo.jpg',
      [{ resize: { width: 1024 } }],
      { compress: 0.5, format: ImageManipulator.SaveFormat.JPEG }
    );
    expect(storage).toHaveBeenCalled();
    expect(mockRef).toHaveBeenCalledWith('images/111_photo.jpg');
    expect(mockPutFile).toHaveBeenCalledWith('file://compressed.jpg', uploadHelpers.JPEG_METADATA);
    expect(mockGetDownloadURL).toHaveBeenCalled();
    expect(url).toBe('https://download');
  });

  it('uploadImage reuses a deterministic storage path when uploadKey is provided', async () => {
    ImageManipulator.manipulateAsync.mockResolvedValue({ uri: 'file://compressed.jpg' });

    const url = await uploadHelpers.uploadImage('file://photo.jpg', { uploadKey: 'queue-123' });

    expect(mockRef).toHaveBeenCalledWith('images/queue-123.jpg');
    expect(mockPutFile).toHaveBeenCalledWith('file://compressed.jpg', uploadHelpers.JPEG_METADATA);
    expect(url).toBe('https://download');
  });

  it('uploadImage deletes the compressed temp file after uploading', async () => {
    ImageManipulator.manipulateAsync.mockResolvedValue({ uri: 'file://compressed.jpg' });

    await uploadHelpers.uploadImage('file://photo.jpg', { uploadKey: 'queue-1' });

    expect(FileSystem.deleteAsync).toHaveBeenCalledWith('file://compressed.jpg', { idempotent: true });
  });

  it('uploadImage still deletes the temp file when the upload fails', async () => {
    ImageManipulator.manipulateAsync.mockResolvedValue({ uri: 'file://compressed.jpg' });
    mockPutFile.mockRejectedValueOnce(new Error('network'));

    await expect(uploadHelpers.uploadImage('file://photo.jpg', { uploadKey: 'q' })).rejects.toThrow('network');
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith('file://compressed.jpg', { idempotent: true });
  });

  it('uploadThumbnail uploads a ~400px JPEG at quality 0.6 under thumbs/', async () => {
    ImageManipulator.manipulateAsync.mockResolvedValue({ uri: 'file://thumb.jpg' });
    mockGetDownloadURL.mockResolvedValue('https://thumb');

    const url = await uploadHelpers.uploadThumbnail('file://photo.jpg', { uploadKey: 'queue-123' });

    expect(ImageManipulator.manipulateAsync).toHaveBeenCalledWith(
      'file://photo.jpg',
      [{ resize: { width: 400 } }],
      { compress: 0.6, format: ImageManipulator.SaveFormat.JPEG }
    );
    expect(mockRef).toHaveBeenCalledWith('thumbs/queue-123.jpg');
    expect(url).toBe('https://thumb');
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith('file://thumb.jpg', { idempotent: true });
  });

  it('uploadThumbnail returns null instead of throwing when generation fails', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    ImageManipulator.manipulateAsync.mockRejectedValue(new Error('decode failed'));

    await expect(uploadHelpers.uploadThumbnail('file://photo.jpg', { uploadKey: 'q' })).resolves.toBeNull();
    expect(mockPutFile).not.toHaveBeenCalled();
  });

  it('uploadOriginal uploads a 1440 px JPEG at quality 0.8 to the user\'s own folder, cacheable by devices only', async () => {
    ImageManipulator.manipulateAsync.mockResolvedValue({ uri: 'file://big.jpg' });

    await uploadHelpers.uploadOriginal('file://photo.jpg', { uid: 'u1', uploadKey: 'queue-123' });

    expect(ImageManipulator.manipulateAsync).toHaveBeenCalledWith(
      'file://photo.jpg',
      [{ resize: { width: 1440 } }],
      { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG }
    );
    expect(mockRef).toHaveBeenCalledWith('originals/u1/queue-123.jpg');
    expect(mockPutFile).toHaveBeenCalledWith('file://big.jpg', {
      contentType: 'image/jpeg',
      cacheControl: 'private, max-age=31536000, immutable',
    });
  });
});
