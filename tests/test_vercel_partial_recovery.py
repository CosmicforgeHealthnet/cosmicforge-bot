"""Synthetic readback of an interrupted promotion, no network or credentials."""
from unittest import TestCase
from unittest.mock import patch
from contextlib import ExitStack
from urllib.error import HTTPError
from urllib.parse import parse_qs,urlsplit
import importlib.util
from pathlib import Path

MODULE=Path(__file__).resolve().parents[1] / "deploy/vps/publish_portals.py"
spec=importlib.util.spec_from_file_location("portal_recovery",MODULE)
p=importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)

SHA='a'*40
OLD='b'*40
SITE='prj_site'
PROJECTS={**p.PORTALS,'website':(SITE,p.APEX)}

class RecoveryTests(TestCase):
    def simulate(self, missing_admin=False, quota_refused=False, drift=False, final_drift=False, prior_user=True):
        aliases={d:'dpl_old'+k for k,(_,d) in PROJECTS.items()}
        user_alias=PROJECTS['user'][1]
        if prior_user:
            aliases[user_alias]='dpl_user'
        aliases['www.'+p.APEX]=aliases[p.APEX]
        staged={'dpl_'+k:(k,project,SHA) for k,(project,_) in PROJECTS.items()}
        staged.update({'dpl_old'+k:(k,project,OLD) for k,(project,_) in PROJECTS.items()})
        builds=[];promotions=[];verified=set();alias_reads=0
        def snapshot(_):
            nonlocal alias_reads
            alias_reads+=1
            if (drift and alias_reads==2) or (final_drift and alias_reads==3):
                return aliases | {user_alias:'dpl_olduser'}
            return dict(aliases)
        def api(path,body=None):
            if path.startswith('/v7/deployments?'):
                project=parse_qs(urlsplit(path).query)['projectId'][0]
                return {'deployments':[{'uid':'dpl_'+k} for k,(owner,_) in PROJECTS.items()
                                       if owner==project and not (k=='admin' and missing_admin)]}
            if path=='/v13/deployments?forceNew=1':
                project=body['project'];builds.append(project)
                if quota_refused or project!=PROJECTS['admin'][0]:
                    raise HTTPError(path,402,'provider quota',{},None)
                return {'id':'dpl_admin'}
            if '/promote/' in path:
                key=path.rsplit('/',1)[-1]
                # All three exact artifacts must be verified before any request.
                self.assertTrue({'dpl_user','dpl_admin','dpl_website'} <= verified)
                promotions.append(key)
                k,_,_=staged[key];aliases[PROJECTS[k][1]]=key
                if k=='website':aliases['www.'+p.APEX]=key
                return {}
            token=urlsplit(path).path.rsplit('/',1)[-1]
            if token in aliases:
                return {'id':aliases[token],'readyState':'READY'}
            k,project,revision=staged[token]
            if revision==SHA:verified.add(token)
            return {'id':token,'projectId':project,'readyState':'READY','target':'production',
                    'gitSource':{'type':'github','repoId':p.REPO_ID,'sha':revision}}
        with ExitStack() as st:
            st.enter_context(patch.object(p,'vercel',side_effect=api))
            for name in ('require_tip','check_gateway','check_website_gateway','require_staging','website_domains','check_serving_portals'):
                st.enter_context(patch.object(p,name,return_value=None))
            st.enter_context(patch.object(p,'website_project',return_value=SITE))
            st.enter_context(patch.object(p,'production_alias_targets',side_effect=snapshot))
            error=None
            try:p.publish(SHA)
            except RuntimeError as exc:error=str(exc)
        return builds,promotions,aliases,error

    def test_partial_retry_retains_approved_alias_without_rebuilding(self):
        builds,promotions,aliases,error=self.simulate()
        self.assertIsNone(error)
        self.assertEqual(builds,[])
        self.assertEqual(promotions,['dpl_admin','dpl_website'])
        self.assertEqual(aliases[PROJECTS['user'][1]],'dpl_user')

    def test_missing_admin_quota_never_rebuilds_already_serving_user(self):
        builds,promotions,aliases,error=self.simulate(missing_admin=True,quota_refused=True)
        self.assertIn('admin build (HTTP 402)',error)
        self.assertEqual(builds,[PROJECTS['admin'][0]])
        self.assertEqual(promotions,[])
        self.assertEqual(aliases[PROJECTS['user'][1]],'dpl_user')

    def test_alias_drift_never_promotes(self):
        builds,promotions,aliases,error=self.simulate(drift=True)
        self.assertIn('Production aliases changed',error)
        self.assertEqual(builds,[])
        self.assertEqual(promotions,[])

    def test_final_readback_drift_cannot_report_success(self):
        builds,promotions,aliases,error=self.simulate(final_drift=True)
        self.assertIn('Production aliases do not match the verified release',error)
        self.assertEqual(builds,[])
        self.assertEqual(promotions,['dpl_admin','dpl_website'])


    def test_two_staged_builds_and_admin_quota_never_promote_partially(self):
        builds,promotions,aliases,error=self.simulate(missing_admin=True,quota_refused=True,prior_user=False)
        self.assertIn('admin build (HTTP 402)',error)
        self.assertEqual(builds,[PROJECTS['admin'][0]])
        self.assertEqual(promotions,[])
        for portal,(_,domain) in PROJECTS.items():
            self.assertEqual(aliases[domain],'dpl_old'+portal)
