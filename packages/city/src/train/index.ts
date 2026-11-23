// The subway train (REALISM RUN lane R4). Train.tsx is mounted by <City>; state.ts is the CityApi half.
export { Train, TRAIN_DRAW_CALLS, bulletInk } from "./Train"
export { PlatformStandIn } from "./StandIn"
export { createTrainState, setTrainPose, setTrainSign, trainDoorRect, trainStop, specFor, type TrainState, type TrainSign } from "./state"
export { CARS, CONSIST_CARS, ARRIVE_M, BRAKE_EXP, arriveOffset, arriveSpeed, familyFor, routeLetter, type CarSpec } from "./consist"
