import React from 'react';
import { Composition } from 'remotion';
import { BigOne, TOTAL, FPS } from './BigOne';
export const Root: React.FC = () => <Composition id="BigOne" component={BigOne} durationInFrames={TOTAL} fps={FPS} width={1280} height={720} />;
