import { useDispatch, useSelector } from "react-redux";
import type { UnknownAction } from "@reduxjs/toolkit";
import type { ThunkDispatch } from "@reduxjs/toolkit";

type AppThunkDispatch = ThunkDispatch<
  Record<string, unknown>,
  unknown,
  UnknownAction
>;

export const useAppDispatch = useDispatch.withTypes<AppThunkDispatch>();
export const useAppSelector = useSelector.withTypes<Record<string, unknown>>();
