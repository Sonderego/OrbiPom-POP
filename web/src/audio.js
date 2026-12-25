'use strict';
// Original stack_effects.mem, unsigned 8-bit mono, 16 kHz.
const OrbiAudio = (() => {
  const samples =
    'gICBgYOFhoaEgoN/d29tbm1scoGNjouMkI2BeXl7dW1rcHZ4e4mZn56cnaCcjntzcGlgXV1gYWNsgpSYlpebnJWIg4eIf3JtcHNzeIeWnJmVlJSNfnFta2VfXV9kanF8jJeZmZqdnpuSioeDeGxnaXF2eYKPl5aPi4uKg3dwbWpkYGBmb3V5gpGbnZubnZ2XjIWCfnVsaGtwdHd/i5OUj4uLiYJ3b21saGRiZWx1fYaSm56dm5ublouAfHp1bmlqb3V5f4iQlJGLh4aCe3NubWtnZWZtdn2EjZednZuYl5WPhn56dnBram10en6Ei5GSj4qHhH94cW1samdmanJ8hYuSmJual5WUkYuCe3d0b2trb3Z9goeNkZGNiIWCfXZwbWxqaGltdoCHjpSYmpmWkpCNh395dXJvbG1yeoCFiY2Qj4uGg4B8dnBtbGtqbHB5g4qPlJeYl5OQjoqEfXh0cW9ucHV8goeKjY+OioWCf3t1cG1sbGxuc3yFi4+TlpeVko6LiIJ7dnNxcHByd36EiIqMjoyJhYF+enVwbm1tbnF2foaMkJKUlZOQjImGgXt2c3FxcXR5f4WIi4yNi4iEgH16dXFubm5wc3h/h4yQkpOTko+Lh4R/enVzcnJzdnqBhomLi4yKh4OAfXl1cm9vb3F1eoGHjI+RkpKQjYqGg356dXNyc3R3fIKGiYqLiomHg398eXZycG9xc3Z7goiMj5CQkI+MiIWBfXl1c3N0dnl9goeJioqKiIaDf3x5dnNxcHJ0eH2CiIyOj4+PjYuHhIB9eXVzc3V3en6Dh4mKiomIhYJ/fHl2c3Fxc3Z6foOIjI6Ojo2MiYaDf3x5dnR0dnh8f4OHiYqJiIeFgn97eXZ0cnJ0d3t/hIiLjY2NjIuIhYJ+e3h2dXV3eX2AhIeJiYmHhoSBfnt5dnRzc3V4fICEiIuMjYyLiYeEgX57eHZ1dnd6foGEh4iJiIeFhIF+e3l2dXR0dnl9gYWIioyMi4qIhoOAfXp4dnZ2eHt/goSHiIiIhoWDgX57eXd1dXV3en6ChYiKi4uKiYeFg4B9enh3dnd5fH+ChYaIiIeGhIOAfnt5eHh5fYGDhYeKi4h/dnFvbGlnanN+hIJ/g42VlI2FhIiIf3JrbHN4dnR6i5aZmJicn52WiH14dnJqYl1cXWBiZWt4iZSanqGiop6XkI2Lg3VqZmdrbm1udIKQmZybmpiVj4R4cGxpZF9cXGBmbHF5iJaeoJ+enp6dmI6Efnx4cmtoaGxydnl/iJGWlZGNioiEfHNta21taWVlZ210eX+Gj5ebnJmXlpaVkYuGg4J/enRvbW9yc3R3fYWKi4mHh4mKhn94dXRybmlmZmltcnd+iJOanZ2dnZybl5GJgn14cmtmZWZqb3R6goqRlJSRj42JhHx0b2xqZ2VkZWpye4OLkpidn5+dmpaTj4d/eHRycG5sa21yeH6ChoqOj42JhYJ/fXp1cnBwcXBvb3F2fYOIjJCTlZWUkpCQkI6JhH98eXVwbWxtcXV4e3+EiYyMi4qJiYaCfXh0cnBta2pscXd+hYuRlpmamZeVk5CLhH12cm5raWlqbnV9g4eMkJKSkI2JhYJ9eHJubGtrbG1wdn2Eio+SlZaXlZKOioeEgHx4dnR0c3NzdXl+goWHiImKiYaDgYB/fXt4dXRzc3JydHd8gYWIi46QkpKRj46Ni4eDfXl2c3Fvb3B0eH2BhYiLjY2MioeFgn96dXFvbWxtbnF3foWLj5KVlpaVko+Lh4N+eXRxb29vcXN4fYKHioyMjYyKh4N/fHp3dXJxcXJzdXh8gYaKjY+Pj4+OjImHhYOBf3x5d3Z1dXZ3en2AgoSFhoaHhoaEg4KAfnt4dnR0dHR2eHyAhIiLjY+QkI+Oi4mGgn56dnNxcHFydHh9goaJi4yMjIuIhoJ/fHh1cnBvcHJ1eX2Dh4uOkJCQj42LiISBfnt4dnR0dHZ4en2AhIeJiYmIh4WDgX99fHp5eHZ2dnd4e32Ag4aIiYqKiomJiIeFhIKAfXt5d3Z3d3h6fH+ChIaHh4iIh4aEgn99enh1dHNzdXd6foKGiYyNjo6NjIqIhYJ+e3h1c3NzdXd6foGFiImKiomIhoSCf3x5d3Z0dHR2eHt+gYWHiouMjIuJiIaEgoB+fHt5eHh4eXp8foCChIWGhoeHiIqMjo6KhYF/fHdvaGJgYGJkZGNkbH+QmJeRjIyTm52ZjX95e39+eXNubnF2enx8fIGLlZubmJKPjo+OiYF5c3BwcnRybGVhYWNmam1vcXZ/jJWYl5aXm5+goJ6Zk4+OjIZ7cGlmZmdpamlpbXWAiZCUk5KRk5STjYV9eHRycGxoZGJhYmRna3F5goyVnJ+hoaCfn56cmZOMg314dXFsaGZlZ2lsb3J1fIWOk5WUko+LiIWCfnlzb25vcnNxbmxrbnF2eXx/goiOk5aXl5aVlpeZmJaRjIeFhIF7c21pZ2doaWttb3R6gomOkI+Ojo6OjoqFfnl1c3FvbGlmZmdqcHV6gIaOlJmcnp6dnJqZl5SQioN9eHRxbWpoZ2dobHB1en6ChouPkZGPi4iFgoB+enZ0cnJzdHNzcnJzdnp+goWHio2Qk5SUk5KRkZGRj42JhYF+endzb2tpaWpsb3J1eX2DiI2QkZCPjYyLiYWBfHh1cnBvbWtqa21xd32DiIyQlJeYmZiXlZKQjouGgXx3dHJwbm1sbG5wdHh9gYSHioyOj46LiIWCgH59enh2dXR1dXR0dHR2eHx/g4WHiYuNj5CQkI+Pjo6NjImGgn97eHVzcG5tbW5xdHh7f4OHio2Oj46MioiGhIF9enZzcXBvbm5vcHN4fYKHi46Rk5SVlZSSkI2LiIWCfnp3dHNycXBxcXN1eHyAg4WHiYqLiomIhYOBf359fHp5eHd3d3d3d3h5e36Bg4WHiIqLjI2NjY2Mi4qJiIWCf3x5dnRycHBvcHJ1eHyAhIeJi42OjYyLiYaEgn98eXZ0cnFwcXJzdXl8gYWIi42Pj5CQj46NioiGg4F+fHp4dnV0dHR1dnd6fH+ChIaIiIiIiIeFhIKBgH5+fXx6eXh4d3d4eHl6fH6Ag4SGh4iJiouMjIuKioiHhYOAfXt4dnRzcnJzdHZ5fYCDhoiKi4uLi4mIhoOBf3x6eHZ0c3NzdHZ4en2Ag4aJi4yNjY2MjIqJh4WDgX99fHp5d3d2dnd4eXp8foCChIWGhoaGhYWEg4KBgH9+fXx7enp5eXl5ent8fn+Bg4SGh4iJiYqKiomIh4aEgoB+fHl3dnV0dHV2eHp9gIOFh4mJioqJiYeGhIKAfXt6eHZ2dXV2d3l7fYCChIaIiYqKiomJiIeFhIKBf359fHt6eXl5eXl6e31+gIGDhIWFhYWFhISDg4KBgH9+fXx7e3p5eXp6e3x9foCBg4SFhoeIiIiIiIeGhYSCgH99e3l4dnZ2d3h5e32AgoSGh4iIiIiHhoWDgoB+fHt5eHh3d3h5enx+gIGDhYaHiIiIiIeGhYSDgoGAf359fHx7enp6ent8fX5/gIGCg4SEhISEhIODg4KBgH9/fn18e3t6ent7fH1+f4GCg4SFhoeHh4eHhoWEg4KAf318enl4eHh4eXp8foCCg4WGh4eHh4aFhIOCgH99fHt6eXl5eXp7fH5/gYKDhIWGhoaGhYWEg4OCgYCAf35+fXx8e3t7fHx9fn+AgYKCg4ODhISEg4ODgoKBgH9+fX18e3t7e3t8fX5/gIGCg4SFhoaGhoaFhYSDgoB/fnx7enl5eXl6e31+gIGDhIWFhoaGhYSEg4GAf359fHt7e3t7e3x9fn+AgoODhISFhYWEhIODgoKBgYCAf35+fX18fHx8fX1+f3+AgYGCgoODg4ODg4OCgoGAgH9+fX18fHx8fHx9fn+AgYKDhISFhYWFhYSEg4KBgH9+fXx7e3p6e3t8fX+AgYKDhISFhYWEhIOCgYB/fn59fHx8fHx8fX1+f4CBgoKDg4ODg4ODg4KCgoGBgYCAf39+fn19fX19fn5/f4CAgYGCgoKDg4ODgoKCgYGAf39+fX19fHx9fX1+f4CBgYKDg4SEhISEg4OCgoGAgH9+fX18fHx8fX1+f4CBgYKDg4ODg4ODgoKBgIB/f35+fX19fX5+fn9/gICBgYKCgoKCgoKCgoGBgYGBgICAf39/fn5+fn5+fn9/gICAgYGBgoKCgoKCgoGBgYCAf39+fn5+fn5+fn9/gICBgYKCgoKCgoKCgoGBgYCAf39+fn5+fn5+fn9/gICBgYGCgoKCgoKBgYGAgIB/f39/f39/f39/f4CAgICBgYGBgYGBgYGBgYGBgYCAgICAgH9/f39/f39/f3+AgICAgYGBgYGBgYGBgYGAgICAf39/f39/f39/f4CAgICBgYGBgYGBgYGBgYGAgICAgH9/f39/f39/gICAgICAgYGBgYGBgYGAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgYGCg4aJjIyKiIeIiIiDd2hhYGJmZWFeXmNyhY+PjY6TmJydmI+FgoWJiYJ1a2ludXl5dXJ1f46ZnZyZlpaYm5qQf3BrbXBvaWJdXF1fYWNmanF6hpGZnp+goaGhoJ6Zko2Mi4d/dW1oZmdpbG1ub3J6hpCUk4+NjpCQjYiAenVyb21qZ2RiYWNnbHF1eX+Jk5ufoaCfnp6fnpuVjoeCf3x4cmplY2NmaGxvcnV7g4uQkpKPjo2NjImDfHZzcnFvbGhlZGVpbnR6foOKkZidn5+enZycm5mVj4eBfXp2cWtnZWVmaWxucHN4gIeNkZKSkI+OjImGgXx2cW9ubm1raWlrb3N3e3+DiI+Vmp6fnp2cm5mWkYqBeXRycHBvbWtpamxucHN1d3yDio+TlZORj42KhoF7dG9tbW1ubm1sbXB0eH2BhIeMk5ibnZ2cmpiWk46IgXp0cnFwb25sa2ttcHJ1eHp9g4mPkpOTkY6NioeBfHZxbm5vb29vbm9xdHl8gISHi5CWmZubm5mWlJGNh4F7dXJxcXBvbm1tbnF0d3l8f4OIjZCSkpGOjIqHgn14c3Bvb29wcHBwcnR4fICDh4qOk5eZmZmXlZOQjIeBfHdzcnFwcG9vb3BydXd6fH+Dh4yPkZGQj4yJhoN+eXVycHBwcHFxcnN1eHx/goaJjZGUlpeXlpSSj4uHgn14dXNycXFwcHBxc3V4en2Ag4eKjY+QkI6MiYaDf3t3dHJxcXFxcnN0dnh7foGFiIuPkpSVlZWTkY6KhoJ9eXZ0cnJxcXFyc3R2eHp9gIOGiYyOj4+OjIqHg4B8eHVzcnJycnNzdXZ4e32BhIeKjZCSk5STkpCNioaCfnp3dXNzcnJyc3R1dnh7fYCDhomLjY6OjoyKh4SAfXp3dXNzcnNzdHV3eXt9gIOGiYyOkJGSkpGPjYmGgn57eHZ1c3Nzc3R1dnd5e32Ag4WIioyNjY2MioeEgX17eHZ1dHNzdHV2d3l7fX+ChYiKjY6QkJGQjoyJhoJ/fHl3dnV0dHR1dnd4eXt9gIKFh4mLjIyMi4qHhIF+e3l3dnV0dHV1d3h5e31/gYSHiYuNjo+Pj46MiYaCf316eHd1dXV1dXZ3eHp7fX+ChIeIiouMjIuJh4WCf3x6eHd2dXV1dnd4eXt8foGDhoiKjI2Ojo6Ni4mGg4B9e3l3dnZ1dnZ3eHl6e31/gYSGiImKi4uKiYeFgoB9e3l4d3Z2dnd3eXp7fH6AgoWHiYuMjY2NjIqIhoOAfnt6eHd2dnZ3d3h5enx9f4GDhYeIiYqKiomHhYOAfnx6eHd3d3d3eHl6e31+gIKEhoiJi4uMjIuKiIaDgX58enl4d3d3d3h5ent8fX+Bg4WGiImJiomIh4WDgX58e3l4eHd3eHh5ent9foCBg4WHiIqKi4uKiYeFg4F/fXt6eXh4eHh4eXp7fH1/gYKEhoeIiYmJiIeFg4F/fXt6eXh4eHh5enp7fX5/gYOEhoeJioqKiYmHhYOBf317enl5eHh5eXp6e3x+f4CCg4WGh4iIiIeGhYOBf318e3p5eXl5eXp7fH1+f4GChIWHiImJiYmIh4WDgX9+fHt6eXl5eXl6e3x8fn+AgoOEhoeHiIiHhoWDgoB+fHt6eXl5eXp6e3x9fn+AgoOFhoeIiIiIh4aFg4KAfnx7enp5eXp6ent8fX5/gIGDhIWGh4eHh4aFg4KAfn18e3p6enp6e3t8fX5/gIGDhIWGh4iIiIeGhYOCgH59fHt6enp6ent7fH1+f4CBgoOFhoaHh4aGhYOCgH99fHt7enp6ent7fH1+f4CBgoOFhoaHh4eHhoWDgoB/fXx7e3p6ent7fHx9fn+AgYKDhIWGhoaGhYSDgoF/fn18e3t7e3t7fHx9fn+AgYKDhIWGhoeHhoWEg4KAf359fHt7e3t7e3x8fX5/gIGCg4SFhYaGhoWEg4KBf359fHx7e3t7e3x8fX5/gIGCg4SEhYaGhoaFhIOCgX9+fXx8e3t7e3x8fX1+f4CAgYKDhIWFhYWFhIOCgYB/fX18fHt7e3x8fX1+f3+AgYKDhIWFhoaFhYSDgoF/fn19fHx8fHx8fH19fn+AgIGCg4SEhYWFhYSDgoGAf359fHx8fHx8fH19fn9/gIGCg4SEhYWFhYWEg4KBgH9+fXx8fHx8fH19fn5/f4CBgoODhISFhYSEg4KBgH9+fX18fHx8fH19fX5/f4CBgoKDhISFhYWEhIOCgYB/fn19fHx8fHx9fX5+f3+AgYKCg4SEhISEhIOCgYB/fn59fXx8fH19fX5+f3+AgYGCg4OEhISEhIODgoGAf35+fX18fH19fX1+fn9/gIGBgoODhISEhIODgoGAgH9+fX19fX19fX1+fn9/gICBgoKDhISEhISDg4KBgH9/fn19fX19fX1+fn5/f4CBgYKCg4OEhISDg4KBgYB/fn59fX19fX19fn5/f4CAgYKCg4OEhISDg4OCgYB/f35+fX19fX19fn5+f3+AgIGCgoODg4ODg4OCgYGAf35+fn19fX19fn5+f3+AgIGBgoKDg4ODg4OCgoGAgH9+fn59fX19fn5+fn9/gICBgYKCg4ODg4OCgoGBgH9/fn5+fX19fn5+fn9/gICBgYKCg4ODg4ODgoKBgIB/f35+fn5+fn5+fn9/f4CAgYGCgoKDg4ODgoKBgYB/f39+fn5+fn5+fn9/f4CAgIGBgoKCg4ODgoKCgYCAf39/fn5+fn5+fn9/f3+AgIGBgYKCgoKCgoKCgYGAgH9/f35+fn5+fn9/f3+AgICBgYGCgoKCgoKCgYGAgIB/f39+fn5+fn9/f3+AgICAgYGBgoKCgoKCgYGBgIB/f39/f39/f39/f39/gICAgIGBgYGCgoKBgYGBgICAf39/f39/f39/f39/gICAgICBgYGBgYGBgYGBgICAgH9/f39/f39/f39/gICAgICBgYGBgYGBgYGBgYCAgIB/f39/f39/f39/gICAgICAgIGBgYGBgYGBgYCAgICAf39/f39/f3+AgICAgICAgICBgYGBgYGBgYCAgICAgICAf39/f4CAgICAgICAgICAgIGBgYGBgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIGBgoOGiYmGhIOEgXdtaGlsamVlbH+OkY2MkJSTjIOAgoF3a2dsdXt6eYCPm6CfnZycmY+AdXJybWRdW1xgZGVocoOSmJqbnJ6enJaNiIeEfHFra29zc3J2gZCZmpaRkJCLgHRubm1pY19fYmdqbnWDk5yfnpydn5+bk4qFhIB3bWdlaG1ydXh/ipKUkY2LjIqEenRxcG1nY2JjZ2xyeoSPmZ6fnp2cnJmTjIaCf3lyamZmaW1xdXqDjJKTkI2MjImDenNvbmxpZmVna3F3foaPl5yenpybmpiTi4N9eXVwa2dnam9zd3uBiZCTko+MioiEfHRwbW1samhoa3F4foOLk5qen52amJWSi4F5dXNycGxrbG5zd3h8hIyTlZOPjImEfnZvbGxtbWxrbXF3foKGjZWbnp2bmJaRjIN6dHJycnBtbW9ydnl8gYmPk5SRjYqGgXpybWxtbW5tbXB2e4GFiZCXmpybmJWSjYZ+d3NycXBvbm9ydXl9gIWMkJOSj4uIg353cW5tbW5vb3BzeX6Dh4ySl5qamZWSjoiCe3VycnFwcG9xdHh8gISJjpGSkY2KhoB6dXFubm5vb3BydnuAhYqOk5eYmJaTj4qEfnh0cnFxcXFxc3d6foKGi4+RkY+MiIN+eHRxb29vcHFzdXl9goeMkJSWl5aUkIyGgHt3dHJxcXFyc3Z5fICFiYyPkJCOioWBe3dzcW9vcHFzdXd7f4SJjZGUlZWUkY2Ig355dnNycXJydHV3e36Dh4qNj4+OjIiDfnp2c3FwcHFydHd5fYGGio6Rk5SUko+KhYB8eHVzcnJzdHV3eX2AhYiLjY6OjYqGgXx4dXNycXFydHZ4e3+Dh4yPkZKTkpCMh4J+end1c3JzdHV3eXt+goaKjI2OjYuIhH97d3VzcnJydHZ4en2AhYmMj5GRkZCNiYWAfHl2dXNzdHV3eHp9gISIioyNjYyKhoJ9end1c3Jyc3V3eXx+goaKjY+QkJCOi4eCfnt4dnR0dHV2eHp8f4KFiIuMjYyLiISAfHl2dXRzdHV2eHt9gISHio2Oj4+Ni4iFgX57eXd1dHV1dXZ4en6DiI2PkI+Oi4aCfXdzcHBwcnZ7foCBg4SGiIqJiIeHh4eHh4WCfnx5dnV1dHNzdXp/hYyQkZGQjYmEf3p0cG9wcnV5fX+AgoSFhoiJiIeGh4eHh4aDgH17eXd1dXRzdHh9goiNkJCPjouHgn14c3BwcnR3e36AgYOFhoeHiIeGhoeHh4aEgn58enl3dXV0dHZ7gIWJjY+PjoyJhYB7dnNxcnR2eXx/gIKDhYaGh4eGhoaHh4aEg4B9e3p4d3V1dXZ5fYKHio2Pjo2Lh4N9eXVzcnN2eHt9f4GChIWGhoaGhoaGhoaFg4F/fXt5eHZ1dXZ4e4CEiIuNjo2MiYWAe3d1c3N1d3p8foCCg4SFhoWFhoaGhoaFhIKAfnx6eXh2dnZ3en2ChomLjY2MioeDfnp2dXR1dnl7fX+BgoSEhYWFhYWGhoaFhIOBf318enl3dnZ3eXx/g4eJi4yMi4iFgXx5dnV1dnh6fH6AgoOEhIWFhYWFhYWFhIOCgH59e3p4d3d3eHt+gYWIiouMi4mGg397eHZ2dnd5e31/gYKDhISEhIWFhYWFhISCgX9+fHt5eHh3eHp8f4OGiIqLi4qIhIF9end2dnd5enx+gIGCg4SEhISEhYWFhISDgYB/fXx6eXh4eHl7foGEhomKi4qJhoN/fHl3d3d4ent9f4CCg4OEhISEhIWFhISDgoF/fn17enl4eHl7fX+ChYeJioqJh4SBfnt5eHd4eXt8foCBgoODg4SEhISEhISDgoGAf358e3p5eXl6fH6Bg4aIiYqJiIaDf316eXh4eXp8fX+AgYKDg4ODhISEhISDg4KBf359fHt6eXl6e31/goSGiImJiIaEgX58enl4eXp7fX6AgYKCg4ODg4SEhISDg4KBgH9+fXx7enp6e3x+gIOFh4iJiIeFg4B9e3p5eXp7fH1/gIGCgoODg4OEhISDg4KCgYB/fXx7e3p6e3x9f4GDhYeIiIeGhIF/fHt6eXp6e31+gIGBgoKDg4ODg4SDg4OCgYB/fn18e3t6e3t9foCChIaHiIeGhYKAfnx7enp6e3x+f4CBgoKCg4ODg4ODg4OCgYGAf359fHt7e3t8fn+Bg4WGh4eHhYOBf318e3p6e3x9fn+AgYKCgoKDg4ODg4OCgoGAf359fHx7e3t8fX6AgoSFhoeHhoSCgH59e3t6e3x9fn+AgYGCgoKCg4ODg4OCgoGBgH9+fXx8e3t8fX5/gYKEhYaGhoWDgX9+fHt7e3t8fX5/gIGBgoKCgoODg4OCgoKBgH9+fn18fHx8fH1+gIGDhIWGhoWEgoB/fXx7e3t8fX5/gIGBgYKCgoKDg4OCgoKBgYB/fn19fHx8fH1+f4GChIWFhoWEg4GAfn18e3t8fX5+f4CBgYGCgoKCgoKCgoKBgYB/f359fXx8fH1+f4CBg4SFhYWFhIKBf359fHx8fH1+f4CAgYGCgoKCgoKCgoKCgYCAf35+fX18fH19fn+AgoOEhYWFhIOBgH59fHx8fH1+f3+AgYGBgoKCgoKCgoKCgYGAf39+fn19fX19fn+AgYKDhIWFhIOCgX9+fXx8fH19fn+AgIGBgYKCgoKCgoKCgYGAgH9/fn19fX19fn5/gIKDhISEhISDgYB/fn18fH19fn9/gICBgYGCgoKCgoKCgoGBgIB/fn59fX19fX5/gIGCg4SEhISDgoF/fn19fX19fn5/gICBgYGBgoKCgoKCgoGBgIB/f35+fX19fX5+f4CBgoOEhISDgoGAf359fX19fX5/f4CAgYGBgYKCgoKCgoGBgYCAf39+fn19fX5+f4CBgoODhISDg4KBgH9+fX19fX5+f4CAgIGBgYGCgoKCgoGBgYCAf39+fn5+fn5+f3+AgYKDg4ODg4KBgH9+fn19fX5+f3+AgIGBgYGBgYKCgoGBgYGAgH9/fn5+fn5+fn+AgYGCg4ODg4KCgYB/fn59fX5+f3+AgICBgYGBgYGCgoGBgYGAgH9/f35+fn5+fn9/gIGCgoODg4OCgYB/f35+fn5+fn9/gICAgYGBgYGBgYGBgYGBgIB/f39+fn5+fn9/gICBgoKDg4OCgoGAf35+fn5+fn9/gICAgYGBgYGBgYGBgYGBgICAf39+fn5+fn5/f4CBgYKCg4OCgoGAgH9+fn5+fn9/f4CAgIGBgYGBgYGBgYGBgICAf39/fn5+fn5/f4CAgYKCgoOCgoGBgH9/fn5+fn5/f4CAgICBgYGBgYGBgYGBgYCAgH9/f35+fn5/f3+AgYGCgoKCgoKBgIB/f35+fn5/f3+AgICBgYGBgYGBgYGBgYCAgH9/f39+fn5/f3+AgIGBgoKCgoKBgYB/f35+fn5/f3+AgICAgYGBgYGBgYGBgYGAgIB/f39/f35/f39/gIGBgoKCgoKCgYCAf39+fn5+f39/gICAgIGBgYGBgYGBgYGAgICAf39/f39/f39/gICBgYKCgoKCgYGAgH9/fn5+f39/gICAgICBgYGBgYGBgYGBgICAf39/f39/f39/gICAgYGCgoKCgYGAgH9/f39/f39/f4CAgICBgYGBgYGBgYGBgICAgH9/f39/f39/f4CAgYGBgoKCgYGBgIB/f39/f39/f4CAgICAgYGBgYGBgYGBgICAgIB/f39/f39/f4CAgIGBgYGBgYGBgICAf39/f39/f4CAgICAgIGBgYGBgYGBgICAgICAf39/f39/f4CAgICBgYGBgYGBgICAf39/f39/f4CAgICAgICAgYGBgYGBgICAgICAgH9/f39/f3+AgICAgYGBgYGBgYCAgH9/f39/f4CAgICAgICAgICAgYGAgICAgICAgIB/f39/f4CAgICAgIGBgYGBgYCAgICAf39/f4CAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICBgYGBgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgYKEhoaEhIWDe3Fta2hmboCNi4eNlpODeX+FfGpjZ3F1d4OXoqSjoqGcjHlwbGVdWltfY2ZwhJSXlJabnZeLhoqJe2tobXR1eomYnZuWlJSNgHNsaGJdXF5kaW54iZidnp6fnpmQiYaDeGxnanB0dn6Nl5iTj4+MgnVubGplX15iaXB3hJSeoJ+dnp2XjYSAfHJoZWlwdXiBjZWVkIyMioJ3b21rZmFgY2t0e4aTnaCfnZycl42Bendya2dpbnR5f4iSlZOOi4mEe3Jta2llYmRqdH2Fj5ien52bmpeQhXx3c25oZ2tyen+GjpOUkIuHhYB4cW1raGVjZW15hY6WnJ6dmpWTkIuFfXdybGhmaXJ9h42SlpOOhoGAfXlzbmtoZWRmcH2Kk5mdnZuWkY6NiIJ6dXBrZ2dsd4KKj5OVkoyEf399eHJta2hmZmp0go2VmZycmZOOi4qGgHhzcGtoaW56hIyQk5SRi4R/fnx3cm1raWdobHiFj5WZm5uXkYyJiIR9d3Jva2lrcn2HjZGSk5CJg359e3ZxbWtqaGpwe4eQlZiZmZWPi4iGgnx2cW5sa210f4iOkZKSjoiCf317dnFta2pqbHN9iZGVmJiXk46Jh4SAenVxbmxscHeBio6RkpCNh4J/fHp2cW5ra2tudX+KkZWXl5WRjImFg395dHBubW5yeYKKj5GRj4uGgn98eXVxbmxrbXB4gYuRlZaVk4+Lh4SBfXl0cG5tb3R7hIuPkZCOioaCfnx5dXJubGxuc3qDi5GUlZSRjoqHg4B8eHRwbm5xdn2Fi4+Rj42JhYJ+e3h1cm9tbXB1fISLkZSUkpCNiYaCf3t3c3Bub3N4f4aMj5CPjIiFgX57eHVyb21ucXZ9hYyRk5ORjouIhYF+e3dzcG9wdHqAh4yPj46Lh4SBfnt4dXJvbm9zeH+GjJGTkpCNioeEgH16dnNwcHJ2e4GHjI+PjYqHhIF9e3h1cnBvcHR6gIeMkJKRj4yJhoOAfXl2c3Fxc3d9g4iMjo6MiYaDgH16eHVycHBydXuBiI2QkZCOi4iFgn58eXd0cnN1eH6Dh4qLi4uKiYaDf3t3dHBtbG90fYeOkZOTj4yIgn17eXl7fHp3d3h6foGChIeJioyMiIWBfHdzbmtrb3Z/iY+Sk5KPi4aAe3p6ent8eXd4eXt+gYKEh4mLjIuHhIF8d3JubGxxeIGKj5GSkY6JhH97ent7e3t5eHh6fH+Bg4SHiouLioeDgHx2cm5sbnN6goqPkZGQjYiDfnt6e3t7enl4eXt9f4GDhYeKioqJhoN/e3Zxbm5wdXyEio+QkI+MhoJ+e3t7e3t6eXl6fH1/gYSFiIqKiYiFgn97dXFvb3F3foSKjpCPjoqFgX17e3t7enp6enp8fn+ChIaIiYqIh4WCfnp1cW9wc3h/hYqOj4+MiYSAfXx7fHt6enp6e31+gIKEhoiJiYiGhIF9eXVxcHF0eoCGio6PjouIg399fHx7e3p6ent7fX+AgoWHiImIh4aEgX14dHJxcnZ7gYaLjY6NioaCf318fHt7e3p6e3x9f4GDhYeIiIiHhYOAfHh0cnJ0d3yCh4uNjYyJhYJ/fXx8e3t7ent7fH5/gYOFh4iIh4aFg397d3Rzc3V5fYOHi42Ni4iEgX59fHx7e3t7e3x9foCBg4WHh4eHhoSCf3t3dHN0dnp+g4iLjIyKh4OAfn18fHt7e3t7fH1+gIKEhYeHh4eGhIF+end1dHV3e3+EiIuMi4mGg4B+fXx8e3t7e3x8fX+AgoSFhoeHhoWDgX16d3V0dXh8gISIiouKiIWCgH59fHx8e3t8fH1+f4GChIWGh4aGhYOAfXp3dXV2eX2BhYiKiomHhIKAfn18fHx8fHx8fX5/gYOEhYaGhoWEgn98eXd2dnd6fYKFiIqKiYaEgX9+fXx8fHx8fHx9foCBg4SFhoaGhYSCf3x5d3Z2eHt+goaIiYmIhoOBf359fHx8fHx8fX1/gIKDhIWGhoaFg4F+fHl3d3d5e3+DhoiJiYeFg4F/fn18fHx8fHx9fn+AgoOEhYaGhYSDgH57eXh3eHl8gIOGiImIhoSCgH9+fXx8fHx8fX1+f4GCg4SFhYWFhIKAfnt5eHd4en2AhIaIiIeGhIKAf359fXx8fH19fX6AgYKDhIWFhYSDgoB9e3l4eHl7foGEhoeIh4WDgYB+fX19fX19fX1+f4CBgoOEhYWFhIOBf317eXh4enx+gYSGh4eGhYOBf359fX19fX19fX5/gIGCg4SFhYWEg4F/fXt5eXl6fH+ChIaHh4aEgoF/fn19fX19fX19fn+AgYODhIWFhIOCgH58e3l5eXt9gIKEhoeGhYSCgH9+fn19fX19fX5+f4CCg4OEhISEg4KAfnx7enl6e32Ag4WGhoaFg4KAf35+fX19fX19fn+AgYKDg4SEhISDgYB+fHt6enp8foCDhYaGhYSDgYB/fn59fX19fX5+f4CBgoODhISEg4KBf358e3p6e3x/gYOFhYaFhIKBgH9+fn19fX19fn5/gIGCg4OEhISDgoF/fXx7enp7fX+Bg4WFhYWDgoGAf35+fX19fX5+f3+AgYKDg4SEg4OCgH99fHt7e3x9f4GDhYWFhIOCgX9/fn5+fX19fn5/f4CBgoODhISDgoGAf318e3t7fH6AgoOEhYWEg4KAf39+fn5+fn5+fn+AgYGCg4ODg4OCgYB+fXx7e3x9foCCg4SFhISCgYB/f35+fn5+fn5+f4CBgYKDg4ODg4KBgH59fHt7fH1/gIKDhISEg4KBgH9/fn5+fn5+fn9/gIGCgoODg4OCgoF/fn18fHx8fn+BgoOEhISDgoGAf35+fn5+fn5+f3+AgYKCg4ODg4KBgH9+fXx8fH1+f4GCg4SEg4OCgYB/fn5+fn5+fn5/gICBgoKDg4ODgoGAf359fHx8fX6AgYKDhISDgoGAgH9+fn5+fn5+f3+AgIGCgoODg4KCgYB/fn18fH19f4CBg4OEg4OCgYB/f35+fn5+fn5/f4CAgYKCg4ODgoKBgH9+fXx8fX5/gIKDg4ODg4KBgH9/f35+fn5+f39/gIGBgoKCg4KCgYCAf359fX19fn+AgoODg4OCgoGAf39/fn5+fn5/f4CAgYGCgoKCgoKBgH9+fn19fX1+f4GCg4ODg4KBgYB/f39+fn5+fn9/gICBgYKCgoKCgoGAf35+fX19fn+AgYKDg4ODgoGAgH9/f35+fn5/f3+AgIGBgoKCgoKBgYB/fn59fX1+f4CBgoODg4KCgYCAf39/fn5+fn9/f4CAgYGCgoKCgoGBgH9+fn19fX5/gIGCgoODgoKBgIB/f39+fn5/f39/gICBgYKCgoKCgYCAf35+fX1+fn+AgYKCg4KCgYGAgH9/f39/f39/f4CAgYGBgoKCgoGBgIB/fn59fX5/f4CBgoKCgoKBgYB/f39/f39/f39/gICBgYGCgoKCgYGAf39+fn5+fn+AgYGCgoKCgoGAgH9/f39/f39/f3+AgIGBgYKCgoGBgYB/f35+fn5+f4CBgYKCgoKBgYCAf39/f39/f39/f4CAgYGBgoKCgYGAgH9/fn5+fn9/gIGBgoKCgoGBgIB/f39/f39/f3+AgICBgYGCgoGBgYCAf39+fn5+f3+AgYGCgoKCgYGAgH9/f39/f39/f4CAgIGBgYGBgYGBgIB/f35+fn5/gICBgYKCgoGBgICAf39/f39/f39/gICAgYGBgYGBgYGAgH9/fn5+f3+AgIGBgoKBgYGAgIB/f39/f39/f4CAgICBgYGBgYGBgICAf39/f39/f4CAgYGBgYGBgYCAgH9/f39/f39/gICAgIGBgYGBgYGAgIB/f39/f3+AgICBgYGBgYGAgICAgH9/f39/f4CAgICAgYGBgYGBgICAgH9/f39/f4CAgIGBgYGBgYCAgICAf39/f3+AgICAgICBgYGBgYGAgICAf39/f3+AgICAgYGBgYGAgICAgICAgICAgICAgICAgICBgYGAgICAgICAf39/f4CAgICAgYGBgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIGDhIOCgXp1dXJwfIuLjJGIdXNzZ2NtcneSo6KhpqOQfXBfWV1jY3CLko2SlouEiX5qaHF2gZqkoZ2cj3hwal1ZXWNlc5GbmZqbk4qIfWpmcHqClaCdlZSOe25qYVpbY2t3kJ6enJyWhoCAdmtteH6HmJ2Xj42DcWlmX1tfanSBlZ6enJ2XioB6bWVreIGKl5uVjoyBcGhlYFxhbXqHmJ+empqWh3t2bmhseYGIlJqXjomBcmhlYV5hbXuHlp+gm5iUh3p1cGlrdoKJkpmYj4eBdWllY2BhbHyIkpyem5eUjH50cGtpcX+JkJaYkoqFfG5lYmFiaXiGj5ecm5iVkYR2bWpqcX2JjZGTk46KgnZoYmBiaHWEjpOWmZiXk4t8b2hpbXiFjpCSkZCLhn1wZWFhZW59jJKUlpiXlI2DdGtpbHN/ipGRkJCOiIF4a2NgZGp2hZCTlZaYlI+IfW5panB4hY6Rj4+Pi4R9c2hhYmhwfYuTk5SWlpGLg3ZqaG11foqRkY+PjoiBeW5kYmVtdoSPlJOUlZSNh31waWpweYOOkpCOj4yFfXVqY2Nocn2KkpOTlJSQioJ3bGltdX6IkJGOjo2KgnpxaGNmbXeCjZKTkpSSjYZ9cmtqcHmCjJCQjo2Mh392bWZkaXF9iJCSkpKSkIqCeG9qbHN9h46Qj42NioR7cmpmZm13gouQkpKSkY2GfXNta294goqOj46Ni4iBeG9oZmlxfIaNkZKRkY+LgnhwbGxyfIaMj4+OjIqFfnRsaGhsdoGKjpGRkY+Nh350bmxvdoGJjY6OjYuIg3pxamhqcHuFjI+RkY+OioN5cW1tcnuEi42OjoyJhoB2bmppbXWAiI2PkJCOjId/dm9tb3V/h4yNjo2LiIR8c2xqa3B6hIqNj5CPjYqEe3NubnJ5g4mMjY2MioaBeXBram10foeMjo+PjoyHgHdxbnB1fYaLjI2Mi4iEfnVua2xxeYKJjY6Pjo2KhHx0b29yeYGIi4yMjIqHgnpzbWxudH2Fio2Ojo2Lh4F5cm9wdXyEiYyMjIuJhX93cG1tcXmAh4uMjI2NjIZ/dnBub3V+iI6Pj4yKhX13cnByc3h+g4eGhomNkY6HfnRua212gY2SkY+Lh4B3c3FydHZ8gYWGhIaKjpCLg3pxbWtwe4aPkZCOioR8dXNyc3V5f4OFhYSIjI+Oh393b2xtdYGKkJCPjYeBeXRzcnR3e4KEhISFio2Oi4R8dG1scHqFjJCPjouEfnd0c3N1eX6DhISEh4uNjYiAeXFtbnR/iI2Qj42IgXt2dHN0d3uAhISEhYiMjYqFfXVvbXF5g4qOj46LhX55dXR0dXl+goSDhIeKjIuIgnpzbm90fYaMjo+MiIJ8eHV0dHd8gIODg4WIi4yKhn93cG5xeIGJjI6Oi4aAe3d1dHV5foGDg4SGiYuLiIN7dG9vdHyEio2OjIiDfXl2dHV3e4CCg4OFh4qLioaAeHJvcXiAh4uNjYuGgXx4dnR2eX2BgoOEhoiKioiEfXVxcHR7g4mMjYyJhH96d3V1d3t/gYKDhIaJiomGgXlzcHJ3foWKjY2KhoJ9eXd1dnl9gIKDhIWHiYmIhH53cnF0eoGHi42MiYSAfHh2dnd7foGCg4SGiImJh4F7dXJzd32EiYyMioeCfnp3dnZ5fX+BgoOFhoiJiIV/eHNydHqAhoqMioiEgn56d3Z2eX6DhISEg4SGioqFfHVvb3aBh4uLiYODhIWAe3ZzcnmDh4eFg3+BiI2Kg3lxbHF7homMioaBg4WEfnp0cXR+hYeGhIF+hIqMh4B2b212f4eKjIeDgYWFgX14c3J5gYaGhoJ/gIeLioR8cm5weoKJi4qFgoOFg397dXJ1fYOGhoWAf4OJioiBeHBvdX6FiouIg4KEhIJ+eXRzeICEh4aDf4GGiomFfXRvcnmBh4uKhYKDhIOBfHdzdnyChYeFgX+Dh4qIgnlycHV8g4mKh4ODhISCf3p1dHl+g4aGg4CAhYiJhn92cXJ4f4aKiYWDg4ODgX14dXZ7gIWGhYGAgoaIiIN7dHF1e4KIioeEg4ODgoB7dnV4fYKGhoOAgYSHiIaAd3Nzd36FiYmFg4ODg4J+eXV2en+EhoWBgIKFh4eEfHVzdXqBh4mHhIODg4KAfHd2eHyBhYaDgIGDhoeGgXl0dHd9hIiIhoSDg4OCf3p3d3p+g4aEgoCChIeHhH13dHV5gIaIh4WDg4ODgX14d3h8gYSFg4GBg4WHhoF6dnR3fIOHh4aEg4ODgn97eHd6foKFhIKBgYOGh4R+eHV1eX+Fh4eFg4ODg4F9eXh4e4CEhYOBgYKEhoaCfHd1d3uChoeGhIOCg4KAfHl4eX2ChISCgYGDhYaEf3p2dnl+hIaGhYOCgoOBfnp4eXt/g4SDgoGChIaGgn14dnd7gYWGhoSDgoOCgH16eHp9gYSEg4GBgoWGhIB7d3Z4fYOFhoWDgoKCgX97eXl7f4KEg4KBgYOFhYN+eXd3e4CEhoaEg4KCgoB9enl6fICDhIOCgYKEhYSBfHh3eX2ChYaFhIKCgoF/fHp5e36Cg4OCgYGDhYWDf3p4d3p/g4WFhIOCgoKAfnt6enyAgoODgoGChIWEgX15d3l8gYSFhYSCgoKBf317ent+gYODgoGBgoSFg397eHh6foKFhYSDgoKCgX58enp8f4KDg4KBgoOEhIJ+enh5fICDhYWEg4KCgYB9e3p7fYCCg4KBgYKEhIOAfHl4en6BhIWEg4KCgoF/fXt6fH+Bg4OCgYGDhISCfnt5eXx/g4SEhIOCgoGAfnx7e32AgoOCgYGCg4SDgH16eXp9gYOEhIOCgoKBf317e3x+gYKDgoGBgoODgn98enl8f4KEhIODgoKBgH58e3t9f4GCgoKBgoODg4F+e3l6fYCDhISDgoKCgYB+fHt8foCCgoKBgYKDg4KAfHp6e36Bg4SDg4KCgYB/fXt7fX+BgoKCgYKCg4OBfnt6e32AgoSEg4KCgoGAfnx7fH6AgoKCgYGCg4OCgH17ent+gYOEg4OCgoGBf318fH1/gYKCgoGBgoODgX98e3t9f4KDg4OCgoKBgH59fHx+gIGCgoGBgoKDgoB+e3t8foCCg4ODgoKBgX9+fHx9foCCgoKBgYKDg4F/fXt7fH+Bg4ODgoKCgYB/fXx8fn+BgoKBgYKCg4KBfnx7fH2AgoODg4KCgYGAfn18fX6AgYKCgYGCgoKBgH18e3x/gYKDg4KCgoGAf359fH1/gYKCgYGBgoKCgX99e3x9gIKDg4KCgoGBgH59fX1+gIGCgoGBgoKCgoB+fHx8foCCg4OCgoGBgH9+fX19f4CBgoGBgYKCgoF/fXx8fX+BgoOCgoKBgYB/fX19foCBgYKBgYGCgoKAfn18fH6AgoODgoKBgYF/fn19fX+AgYKBgYGCgoKBf358fH1/gYKDgoKCgYGAf359fX5/gYGBgYGBgoKCgH99fH1+gIGCgoKCgYGBgH99fX1/gIGBgYGBgYKCgYB+fXx9f4CCgoKCgoGBgH9+fX1+f4CBgYGBgYKCgoB/fX19foCBgoKCgoGBgYB/fn1+foCBgYGBgYGCgoGAfn19fX+AgYKCgoKBgYB/fn59fn+AgYGBgYGBgoGBf359fX5/gYKCgoKBgYGAf35+fn6AgIGBgYGBgYKBgH99fX1/gIGCgoKBgYGAgH9+fn5/gIGBgYGBgYGBgYB+fX1+f4CBgoKBgYGBgH9+fn5/f4CBgYGBgYGBgYB/fn1+f4CBgYKBgYGBgIB/fn5+f4CBgYGBgYGBgYGAf35+fn+AgYGBgYGBgYCAf35+f3+AgYGBgYGBgYGAf35+fn+AgYGBgYGBgYCAf39+f3+AgIGBgYGBgYGBgH9+fn5/gIGBgYGBgYCAgH9/f39/gICBgYGBgYGBgIB/f35/gICBgYGBgYGAgIB/f39/gICAgYGBgYGBgIB/f39/f4CAgYGBgYGAgIB/f39/gICAgICAgIGBgYCAf39/f4CAgYGBgYGAgICAf39/f4CAgICAgICAgICAgH9/f3+AgIGBgYCAgICAgH9/f4CAgICAgICAgICAgIB/f3+AgICAgICAgICAgICAgICAgICAgICAgICAgICAf3+AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIA=';

  let quiet = false,
    bgmEnabled = true,
    bgmSuspended = false,
    bgmEl = null,
    bgmBaseVol = 0.32,
    voiceDucked = false,
    eventDuckUntil = 0,
    duckTimer = null,
    audio,
    master,
    pcm,
    unlocking;
  function ensureBgm() {
    if (bgmEl || typeof Audio === 'undefined') return bgmEl;
    try {
      bgmEl = new Audio('./assets/bgm-xiangjianhuan.mp3');
      bgmEl.loop = true;
      bgmEl.preload = 'auto';
      bgmEl.volume = bgmBaseVol;
    } catch {
      bgmEl = null;
    }
    return bgmEl;
  }
  function syncBgmPlay() {
    const el = ensureBgm();
    if (!el) return;
    if (bgmEnabled && !bgmSuspended) {
      if (el.paused) {
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } else if (!el.paused) {
      el.pause();
    }
  }
  function setBgm(enabled) {
    bgmEnabled = !!enabled;
    syncBgmPlay();
  }
  function suspendBgm(paused) {
    bgmSuspended = !!paused;
    syncBgmPlay();
  }
  function applyBgmVolume() {
    if (!bgmEl) return;
    bgmEl.volume = voiceDucked || Date.now() < eventDuckUntil ? bgmBaseVol * 0.28 : bgmBaseVol;
  }
  function setVoiceDuck(active) {
    voiceDucked = !!active;
    applyBgmVolume();
  }
  function duckBgm(ms = 1100) {
    if (!bgmEl || bgmEl.paused) return;
    clearTimeout(duckTimer);
    eventDuckUntil = Date.now() + ms;
    applyBgmVolume();
    duckTimer = setTimeout(() => {
      eventDuckUntil = 0;
      applyBgmVolume();
    }, ms);
  }
  function mute(value) {
    quiet = value;
    if (master) master.gain.value = quiet ? 0 : 0.53;
  }
  function awaken() {
    syncBgmPlay();
    if (quiet) return;
    try {
      if (!audio) {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        audio = new Context();
        master = audio.createGain();
        master.gain.value = 0.53;
        master.connect(audio.destination);
        // Five 4096-byte unsigned PCM blocks from stack_effects.mem.
        const raw = atob(samples);
        pcm = Array.from({ length: 5 }, (_, i) => {
          const buf = audio.createBuffer(1, 4096, 16000),
            arr = buf.getChannelData(0);
          for (let j = 0; j < 4096; j++) arr[j] = (raw.charCodeAt(i * 4096 + j) - 128) / 128;
          return buf;
        });
        // Prime iOS in the original user gesture, before any asynchronous work.
        const silent = audio.createBufferSource();
        silent.buffer = audio.createBuffer(1, 1, audio.sampleRate);
        silent.connect(master);
        silent.start(0);
      }
      if (audio.state !== 'running' && !unlocking) {
        unlocking = audio
          .resume()
          .catch(() => {})
          .finally(() => {
            unlocking = null;
          });
      }
    } catch {
      audio = null;
    }
  }
  function sound(type, id = 0) {
    if (quiet || !audio || !master) return;
    if (audio.state !== 'running' && unlocking) {
      const queued = Date.now();
      unlocking.then(() => {
        if (audio?.state === 'running' && Date.now() - queued < 900) sound(type, id);
      });
      return;
    }
    const t = audio.currentTime + (type === 'start' ? 0.028 : 0.006);
    if (type === 'pop' && pcm) {
      const idx = Math.max(0, Math.min(4, id));
      const a = audio.createBufferSource(),
        gain = audio.createGain();
      a.buffer = pcm[idx];
      if (id > 4) a.playbackRate.value = Math.min(1.65, 1 + (id - 4) * 0.08);
      gain.gain.value = 0.95;
      a.connect(gain).connect(master);
      a.start(t);
      return;
    }
    if (type === 'shatter') {
      // Layer 1: crisp high-pass noise burst for the ice crack transient
      const len = Math.floor(audio.sampleRate * 0.13);
      const buf = audio.createBuffer(1, len, audio.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, 2.6);
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const noise = audio.createBufferSource();
      noise.buffer = buf;
      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(3400, t);
      filter.frequency.exponentialRampToValueAtTime(5800, t + 0.11);
      filter.Q.value = 1.6;
      const ng = audio.createGain();
      ng.gain.setValueAtTime(0.55, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      noise.connect(filter).connect(ng).connect(master);
      noise.start(t);
      // Layer 2: bright crystalline ice-shard chimes
      for (const [offset, freq, dur, vol] of [
        [0, 2637, 0.065, 0.2],
        [0.018, 3520, 0.06, 0.18],
        [0.038, 3136, 0.075, 0.16],
        [0.06, 4186, 0.085, 0.13],
      ]) {
        const osc = audio.createOscillator(),
          g = audio.createGain(),
          at = t + offset;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, at);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.04, at + dur);
        g.gain.setValueAtTime(0.001, at);
        g.gain.linearRampToValueAtTime(vol, at + 0.003);
        g.gain.exponentialRampToValueAtTime(0.001, at + dur);
        osc.connect(g).connect(master);
        osc.start(at);
        osc.stop(at + dur + 0.01);
      }
      return;
    }
    if (type === 'unlock' || type === 'record' || type === 'achieve' || type === 'victory' || type === 'shield' || type === 'evolution') {
      const seq =
        type === 'evolution'
          ? [
              [0, 523, 0.08, 0.24],
              [0.06, 659, 0.08, 0.25],
              [0.12, 784, 0.09, 0.26],
              [0.19, 1047, 0.12, 0.28],
              [0.27, 1319, 0.13, 0.28],
              [0.36, 1568, 0.16, 0.26],
              [0.46, 2093, 0.34, 0.24],
            ]
          : type === 'victory'
          ? [
              [0, 523, 0.08, 0.26],
              [0.08, 659, 0.08, 0.26],
              [0.16, 784, 0.09, 0.28],
              [0.25, 1047, 0.11, 0.3],
              [0.37, 1319, 0.11, 0.28],
              [0.49, 1568, 0.32, 0.32],
            ]
          : type === 'shield'
            ? [
                [0, 392, 0.07, 0.28],
                [0.06, 587, 0.09, 0.28],
                [0.14, 880, 0.18, 0.3],
                [0.24, 1175, 0.22, 0.26],
              ]
            : type === 'achieve'
              ? [
                  [0, 523, 0.065, 0.24],
                  [0.06, 784, 0.065, 0.25],
                  [0.12, 1047, 0.08, 0.26],
                  [0.19, 1319, 0.24, 0.3],
                ]
              : type === 'record'
                ? [
                    [0, 784, 0.08, 0.24],
                    [0.075, 988, 0.08, 0.24],
                    [0.15, 1175, 0.09, 0.26],
                    [0.23, 1568, 0.22, 0.3],
                  ]
                : [
                    [0, 523, 0.07, 0.24],
                    [0.065, 659, 0.07, 0.24],
                    [0.13, 784, 0.08, 0.26],
                    [0.2, 1047, 0.18, 0.28],
                  ];
      for (const [offset, freq, dur, vol] of seq) {
        const osc = audio.createOscillator(),
          g = audio.createGain(),
          at = t + offset;
        osc.type = type === 'unlock' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, at);
        g.gain.setValueAtTime(0.001, at);
        g.gain.linearRampToValueAtTime(vol, at + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, at + dur);
        osc.connect(g).connect(master);
        osc.start(at);
        osc.stop(at + dur + 0.01);
      }
      return;
    }
    if (type === 'thunderCol') {
      // Zhuang Fangyi「惊霆无声」: deep golden rumble + crackling discharge + bright gold chord.
      const len = Math.floor(audio.sampleRate * 0.42);
      const buf = audio.createBuffer(1, len, audio.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, 1.55) * (i < 1200 ? i / 1200 : 1);
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const noise = audio.createBufferSource();
      noise.buffer = buf;
      const filt = audio.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(2400, t);
      filt.frequency.exponentialRampToValueAtTime(260, t + 0.4);
      filt.Q.value = 0.9;
      const ng = audio.createGain();
      ng.gain.setValueAtTime(0.62, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      noise.connect(filt).connect(ng).connect(master);
      noise.start(t);
      const sub = audio.createOscillator(), sg = audio.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(140, t);
      sub.frequency.exponentialRampToValueAtTime(48, t + 0.34);
      sg.gain.setValueAtTime(0.38, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      sub.connect(sg).connect(master);
      sub.start(t);
      sub.stop(t + 0.38);
      for (const [offset, freq, dur, vol] of [
        [0, 1047, 0.22, 0.24],
        [0.04, 1319, 0.24, 0.22],
        [0.08, 1568, 0.28, 0.24],
        [0.14, 2093, 0.36, 0.2],
      ]) {
        const osc = audio.createOscillator(),
          g = audio.createGain(),
          at = t + offset;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, at);
        g.gain.setValueAtTime(0.001, at);
        g.gain.linearRampToValueAtTime(vol, at + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, at + dur);
        osc.connect(g).connect(master);
        osc.start(at);
        osc.stop(at + dur + 0.01);
      }
      return;
    }
    if (type === 'duskMelt') {
      // Laevatain「黄昏」: warm blazing sweep + shimmering melt chimes.
      const len = Math.floor(audio.sampleRate * 0.45);
      const buf = audio.createBuffer(1, len, audio.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.sin(Math.PI * Math.pow(i / len, 0.72));
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const noise = audio.createBufferSource();
      noise.buffer = buf;
      const filt = audio.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(220, t);
      filt.frequency.exponentialRampToValueAtTime(1900, t + 0.2);
      filt.frequency.exponentialRampToValueAtTime(420, t + 0.45);
      filt.Q.value = 1.1;
      const ng = audio.createGain();
      ng.gain.setValueAtTime(0.58, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      noise.connect(filt).connect(ng).connect(master);
      noise.start(t);
      for (const [offset, freq, dur, vol] of [
        [0.08, 1397, 0.14, 0.12],
        [0.14, 1760, 0.16, 0.12],
        [0.21, 2349, 0.2, 0.11],
      ]) {
        const osc = audio.createOscillator(), g = audio.createGain(), at = t + offset;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, at);
        g.gain.setValueAtTime(0.001, at);
        g.gain.linearRampToValueAtTime(vol, at + 0.006);
        g.gain.exponentialRampToValueAtTime(0.001, at + dur);
        osc.connect(g).connect(master);
        osc.start(at);
        osc.stop(at + dur + 0.01);
      }
      return;
    }
    if (type === 'swordCross' || type === 'clawSlash' || type === 'frostSlash') {
      const hits = type === 'frostSlash' ? [[0, 2200, 520, 0.16], [0.06, 3600, 1200, 0.14]] : type === 'swordCross' ? [[0, 1950, 420, 0.11], [0.075, 2400, 520, 0.12]] : [[0, 1500, 320, 0.085], [0.055, 1750, 380, 0.09]];
      for (const [off, f1, f2, dur] of hits) {
        const at = t + off;
        const osc = audio.createOscillator(), g = audio.createGain();
        osc.type = type === 'frostSlash' ? 'sine' : 'sawtooth';
        osc.frequency.setValueAtTime(f1, at);
        osc.frequency.exponentialRampToValueAtTime(f2, at + dur);
        const filt = audio.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.value = type === 'frostSlash' ? 3200 : 1800;
        filt.Q.value = 1.4;
        g.gain.setValueAtTime(0.001, at);
        g.gain.linearRampToValueAtTime(0.24, at + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, at + dur);
        osc.connect(filt).connect(g).connect(master);
        osc.start(at);
        osc.stop(at + dur + 0.01);
      }
      return;
    }
    if (type === 'arcChain') {
      for (const [off, freq] of [[0, 1480], [0.045, 2217], [0.09, 1760], [0.135, 2637]]) {
        const at = t + off;
        const osc = audio.createOscillator(), g = audio.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, at);
        const filt = audio.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = 3400;
        g.gain.setValueAtTime(0.001, at);
        g.gain.linearRampToValueAtTime(0.14, at + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.055);
        osc.connect(filt).connect(g).connect(master);
        osc.start(at);
        osc.stop(at + 0.06);
      }
      return;
    }
    if (type === 'windArrows') {
      for (const off of [0, 0.055, 0.11]) {
        const at = t + off;
        const len = Math.floor(audio.sampleRate * 0.1);
        const buf = audio.createBuffer(1, len, audio.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * (i / len));
        const src = audio.createBufferSource(); src.buffer = buf;
        const filt = audio.createBiquadFilter(); filt.type = 'highpass';
        filt.frequency.setValueAtTime(1600, at);
        filt.frequency.exponentialRampToValueAtTime(4200, at + 0.09);
        const ng = audio.createGain();
        ng.gain.setValueAtTime(0.28, at);
        ng.gain.exponentialRampToValueAtTime(0.001, at + 0.1);
        src.connect(filt).connect(ng).connect(master);
        src.start(at);
      }
      return;
    }
    if (type === 'blast') {
      const sub = audio.createOscillator(), sg = audio.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(165, t);
      sub.frequency.exponentialRampToValueAtTime(42, t + 0.24);
      sg.gain.setValueAtTime(0.42, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      sub.connect(sg).connect(master);
      sub.start(t); sub.stop(t + 0.28);
      const len = Math.floor(audio.sampleRate * 0.2);
      const buf = audio.createBuffer(1, len, audio.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.0);
      const src = audio.createBufferSource(); src.buffer = buf;
      const filt = audio.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 1100;
      const ng = audio.createGain(); ng.gain.setValueAtTime(0.48, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      src.connect(filt).connect(ng).connect(master); src.start(t);
      return;
    }
    if (type === 'inkFlow' || type === 'pohuiBurst' || type === 'wildResonance') {
      const seq =
        type === 'inkFlow'
          ? [[0, 784, 0.11, 0.2], [0.055, 880, 0.12, 0.2], [0.11, 1175, 0.18, 0.18]]
          : type === 'pohuiBurst'
            ? [[0, 440, 0.22, 0.22], [0.03, 880, 0.22, 0.18], [0.08, 1319, 0.26, 0.16]]
            : [[0, 523, 0.18, 0.2], [0.04, 784, 0.2, 0.2], [0.08, 1047, 0.24, 0.2], [0.12, 1568, 0.3, 0.18]];
      for (const [off, freq, dur, vol] of seq) {
        const at = t + off;
        const osc = audio.createOscillator(), g = audio.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, at);
        g.gain.setValueAtTime(0.001, at);
        g.gain.linearRampToValueAtTime(vol, at + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, at + dur);
        osc.connect(g).connect(master);
        osc.start(at); osc.stop(at + dur + 0.01);
      }
      return;
    }
    if (type === 'lightning') {
      // Golden thunder: crisp crackle + warm bright resonant chord (gold feel, not dark/purple).
      const len = Math.floor(audio.sampleRate * 0.22);
      const buf = audio.createBuffer(1, len, audio.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.1);
      }
      const noise = audio.createBufferSource();
      noise.buffer = buf;
      const filt = audio.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(1900, t);
      filt.frequency.exponentialRampToValueAtTime(620, t + 0.2);
      filt.Q.value = 1.2;
      const ng = audio.createGain();
      ng.gain.setValueAtTime(0.45, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      noise.connect(filt).connect(ng).connect(master);
      noise.start(t);
      for (const [offset, freq, dur, vol] of [
        [0, 1047, 0.14, 0.22],
        [0.025, 1319, 0.16, 0.2],
        [0.05, 1568, 0.22, 0.22],
        [0.09, 2093, 0.18, 0.14],
      ]) {
        const osc = audio.createOscillator(),
          g = audio.createGain(),
          at = t + offset;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, at);
        g.gain.setValueAtTime(0.001, at);
        g.gain.linearRampToValueAtTime(vol, at + 0.006);
        g.gain.exponentialRampToValueAtTime(0.001, at + dur);
        osc.connect(g).connect(master);
        osc.start(at);
        osc.stop(at + dur + 0.01);
      }
      return;
    }
    if (type === 'flame') {
      const len = Math.floor(audio.sampleRate * 0.28);
      const buf = audio.createBuffer(1, len, audio.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.sin(Math.PI * (i / len)) * Math.pow(1 - i / len, 0.8);
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const noise = audio.createBufferSource();
      noise.buffer = buf;
      const filt = audio.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(320, t);
      filt.frequency.exponentialRampToValueAtTime(1400, t + 0.14);
      filt.frequency.exponentialRampToValueAtTime(480, t + 0.28);
      filt.Q.value = 1.4;
      const ng = audio.createGain();
      ng.gain.setValueAtTime(0.55, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      noise.connect(filt).connect(ng).connect(master);
      noise.start(t);
      return;
    }
    const notes =
      {
        start: [
          [0, 523, 0.06],
          [0.06, 659, 0.06],
          [0.12, 784, 0.085],
        ],
        drop: [[0, 566, 0.065, 185]],
        swap: [
          [0, 880, 0.042],
          [0.042, 589, 0.058],
        ],
        flip: [[0, 253, 0.21, 878]],
        over: [
          [0, 523, 0.11],
          [0.11, 392, 0.11],
          [0.22, 311, 0.11],
          [0.33, 261, 0.18],
        ],
        tap: [[0, 660, 0.064, 880]],
        unpick: [[0, 540, 0.058, 410]],
        hold: [
          [0, 520, 0.045, 760],
          [0.045, 760, 0.055, 620],
        ],
        timeAdd: [
          [0, 1047, 0.055],
          [0.055, 1568, 0.12],
        ],
        draft: [
          [0, 587, 0.055],
          [0.055, 784, 0.06],
          [0.115, 1175, 0.11],
        ],
        cardPick: [
          [0, 659, 0.055],
          [0.05, 988, 0.09],
        ],
        tornado: [
          [0, 340, 0.11, 1280],
          [0.09, 1180, 0.12, 620],
        ],
        slash: [[0, 1650, 0.095, 360]],
        rockCrack: [[0, 190, 0.075, 95]],
        rockBreak: [
          [0, 160, 0.09, 70],
          [0.03, 310, 0.08, 120],
        ],
        sing: [
          [0, 1047, 0.07],
          [0.07, 1319, 0.07],
          [0.14, 1568, 0.16],
        ],
        stageUp: [
          [0, 440, 0.08],
          [0.08, 554, 0.08],
          [0.16, 659, 0.16],
        ],
        eventWarn: [
          [0, 880, 0.06],
          [0.11, 880, 0.06],
        ],
        bad: [[0, 210, 0.09, 150]],
        bonus: [
          [0, 880, 0.055],
          [0.055, 1319, 0.11],
        ],
        danger: [
          [0, 440, 0.08],
          [0.095, 349, 0.12],
        ],
        warn: [[0, id <= 1 ? 1175 : 988, 0.055]],
        safe: [
          [0, 659, 0.065],
          [0.065, 880, 0.11],
        ],
      }[type] || [];
    for (const [offset, f, d, f2] of notes) {
      const osc = audio.createOscillator(),
        v = audio.createGain(),
        at = t + offset;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, at);
      if (f2) osc.frequency.linearRampToValueAtTime(f2, at + d);
      v.gain.setValueAtTime(0, at);
      v.gain.linearRampToValueAtTime(type === 'warn' ? 0.2 : 0.32, at + 0.004);
      v.gain.setValueAtTime(type === 'warn' ? 0.2 : 0.32, at + d - 0.016);
      v.gain.linearRampToValueAtTime(0, at + d);
      osc.connect(v).connect(master);
      osc.start(at);
      osc.stop(at + d + 0.01);
    }
  }
  return { mute, setBgm, suspendBgm, duckBgm, setVoiceDuck, awaken, sound };
})();
