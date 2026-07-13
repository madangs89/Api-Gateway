import jwt from "jsonwebtoken";

export const verifyToken = async (
  token: string,
  secretKey: string,
): Promise<boolean> => {
  try {
    const decoded = jwt.verify(token, secretKey);
    if (decoded) {
      return true;
    }
    return false;
  } catch (error) {
    return false;
  }
};
