/** Repositorio de TypeORM con todos los métodos usados por los servicios reemplazados por jest.fn(). */
export type MockRepository<T = any> = Record<keyof T | string, jest.Mock>;

export function createMockRepository<T = any>(): MockRepository<T> {
  return {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    createQueryBuilder: jest.fn(),
  } as unknown as MockRepository<T>;
}
