// Color antiguo → [token nuevo, hex nuevo]. #006a61 y sus tonos oscuros se deciden según el uso.
export const TABLA = {
  '0e1c2e': ['carbon', '#1C1C1E'], '00201d': ['carbon', '#1C1C1E'], '2c1325': ['carbon', '#1C1C1E'],
  '86f2e4': ['lima', '#A6DCD4'], '6bd8cb': ['lima', '#A6DCD4'],
  'fbcfe8': ['rosa', '#FADADD'], 'ffdad6': ['rosa', '#FADADD'], 'ffd8ed': ['rosa', '#FADADD'],
  'f8db42': ['mantequilla', '#F6D066'], '765469': ['tinta-suave', '#6E6E76'], 'e5bad3': ['lavanda', '#B8B5E1'],
  'fbfbf9': ['fondo', '#F6F7FB'], 'f9f9ff': ['fondo', '#F6F7FB'], 'f5f7fb': ['fondo', '#F6F7FB'], 'f9fafe': ['fondo', '#F6F7FB'],
  'f0f3ff': ['nube', '#E8E9EF'], 'e6e9f0': ['nube', '#E8E9EF'], 'eef0f5': ['nube', '#E8E9EF'], 'e7eeff': ['nube', '#E8E9EF'], 'cddbf4': ['nube', '#E8E9EF'],
  'ba1a1a': ['error', '#D9534F'], '93000a': ['error', '#D9534F'],
};
export const VERDE = '006a61';
export const VERDE_OSCURO = ['005049', '00504a', '004f47', '004d47', '004d40', '003833'];
export const VIEJOS = [...Object.keys(TABLA), VERDE, ...VERDE_OSCURO];
