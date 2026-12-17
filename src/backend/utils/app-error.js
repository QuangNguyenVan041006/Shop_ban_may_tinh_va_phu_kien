export class AppError extends Error {
  constructor(status, code, message, fields = []) {
    super(message);
    this.name = "AppError";
    Object.assign(this, { status, code, fields });
  }
}
