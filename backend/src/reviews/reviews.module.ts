import { Module } from '@nestjs/common';
import { ReviewsService } from './reviews.service';

/** Product reviews. Imported by Demo (buyer, seller, catalog) and the seed; the TikTok router never imports it (DECISIONS RV-1). */
@Module({ providers: [ReviewsService], exports: [ReviewsService] })
export class ReviewsModule {}
