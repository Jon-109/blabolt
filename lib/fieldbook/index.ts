import { acquisition, expansion } from './deals';
import { liquidity, revolving } from './operations';
import { outreach, programs } from './outreach';
import { equipment, property } from './projects';
import { personal, statements } from './statements';
import { closing, qualification } from './underwriting';

const series = [qualification, closing, statements, personal, liquidity, revolving, equipment, property, acquisition, expansion, programs, outreach];
export const fieldbookPosts = series.flatMap(group => group.posts);
export const fieldbookPaths = series.map(group => group.path);
